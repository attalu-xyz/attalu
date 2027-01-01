/** A vault in memory, and the recovery secret over `localStorage`. */
import { sha256 } from "@noble/hashes/sha2.js";
import { ExchangeError, type Signer } from "../exchange/exchange";
import type { MemoryExchange } from "../exchange/memory";
import { WORDS } from "./memory-words";
import { type FundStep, NOTE, type Recovery, type Vault } from "./vault";

export type VaultStep = "deposit" | FundStep;

export interface MemoryVaultOptions {
  exchange: MemoryExchange;
  recovery: Recovery;
  /** How long each step takes. */
  wait?: (step: VaultStep) => Promise<void>;
  crowd?: number;
}

export interface MemoryVault extends Vault {
  /** This step fails once, the next time it runs after `after` more runs. */
  failNext(step: VaultStep, after?: number): void;
}

export function memoryVault({
  exchange,
  recovery,
  wait = async () => {},
  crowd = 143,
}: MemoryVaultOptions): MemoryVault {
  /** Notes by recovery phrase, so that restoring another phrase finds its own. */
  const notes = new Map<string, number>();
  /** Notes already moved by a `fund` that has not finished. */
  const moved = new Map<string, number>();
  /** Runs left before each step fails. */
  const failing = new Map<VaultStep, number>();

  const mine = () => (recovery.exists() ? (notes.get(recovery.phrase()) ?? 0) : 0);
  async function run(step: VaultStep) {
    await wait(step);
    const after = failing.get(step);
    if (after) failing.set(step, after - 1);
    else if (failing.delete(step)) throw new ExchangeError(step === "proving" ? "unknown" : "offline");
  }
  const count = (n: number) => {
    if (!Number.isInteger(n) || n < 1) throw new ExchangeError("bad-input");
  };
  async function account(marketId: number): Promise<Signer> {
    const seed = new TextEncoder().encode(`${recovery.phrase()}/${marketId}`);
    const hex = Array.from(sha256(seed), (b) => b.toString(16).padStart(2, "0")).join("");
    return { address: `G${hex.slice(0, 55).toUpperCase()}`, sign: async (xdr) => xdr };
  }

  return {
    failNext: (step, after = 0) => void failing.set(step, after),
    crowd: async () => crowd,
    notes: async () => mine(),
    account,
    async deposit(from, n) {
      count(n);
      const phrase = recovery.phrase();
      await run("deposit");
      await exchange.payVault(from, BigInt(n) * NOTE);
      notes.set(phrase, (notes.get(phrase) ?? 0) + n);
      crowd += n;
    },
    async fund(marketId, n, onStep, again = false) {
      count(n);
      const phrase = recovery.phrase();
      const to = (await account(marketId)).address;
      const key = `${phrase}/${marketId}`;
      // As on chain: only the request tried again counts what it moved before.
      const done = again ? (moved.get(key) ?? 0) : 0;
      moved.set(key, done);
      if ((notes.get(phrase) ?? 0) < n - done) throw new ExchangeError("not-enough-money");
      for (let note = done + 1; note <= n; note++) {
        const left = notes.get(phrase) ?? 0;
        onStep("proving", note);
        await run("proving");
        onStep("sending", note);
        await run("sending");
        await exchange.vaultPays(to, NOTE);
        notes.set(phrase, left - 1);
        moved.set(key, note);
      }
      moved.delete(key);
    },
  };
}

/** Eleven random bytes and one to check them, a word each: twelve, like the real vault key. */
const LENGTH = 12;
const checksum = (bytes: Uint8Array) => sha256(bytes)[0] as number;

export function localRecovery(storage: Storage, key = "recovery"): Recovery {
  const stored = (): { phrase: string; saved: boolean } | null => {
    const text = storage.getItem(key);
    return text ? JSON.parse(text) : null;
  };
  const store = (phrase: string, saved: boolean) => storage.setItem(key, JSON.stringify({ phrase, saved }));

  return {
    exists: () => stored() !== null,
    phrase() {
      const have = stored();
      if (have) return have.phrase;
      const secret = crypto.getRandomValues(new Uint8Array(LENGTH - 1));
      const phrase = [...secret, checksum(secret)].map((b) => WORDS[b]).join(" ");
      store(phrase, false);
      return phrase;
    },
    confirmSaved() {
      const have = stored();
      if (have) store(have.phrase, true);
    },
    isSaved: () => stored()?.saved ?? false,
    restore(phrase) {
      const words = phrase.trim().toLowerCase().split(/\s+/);
      const bytes = words.map((word) => WORDS.indexOf(word));
      const secret = new Uint8Array(bytes.slice(0, -1));
      if (words.length !== LENGTH || bytes.includes(-1) || bytes.at(-1) !== checksum(secret)) {
        throw new Error("not a recovery phrase");
      }
      // Whoever typed the words has them.
      store(words.join(" "), true);
    },
  };
}
