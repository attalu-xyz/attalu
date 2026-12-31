/**
 * `Vault` on `contracts/vault`. The phrase stays on this device; the chain gets leaves, proofs and
 * nullifiers. The chain is the record of the notes; what is stored here only says what was under way.
 */
import { bytesToHex } from "@noble/hashes/utils.js";
import { Address, Keypair, nativeToScVal, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import type { Chain, Refusals } from "../exchange/chain-invoke";
import { ExchangeError, type Signer } from "../exchange/exchange";
import type { Prover } from "./prover/client";
import { createTree } from "./prover/tree";
import { type Keys, keysOf } from "./recovery";
import type { Recovery, Vault } from "./vault";

/** A note costs two ledger writes and the network allows a transaction 200, so 98 notes just fit. */
const MOST_AT_ONCE = 90;
/** Leaves in one answer of the contract. */
const PAGE = 100;
/** This many numbers in a row without a note on chain end the search. */
const GAP = 20;
/** Contract error 2 is "leaf already there". 6, 10 and 13 are the token's: no account, too little, no trustline. */
const DEPOSIT: Refusals = {
  2: "bad-input",
  6: "not-enough-money",
  10: "not-enough-money",
  13: "not-enough-money",
};

export interface ChainVaultOptions {
  chain: Chain;
  passphrase: string;
  vaultId: string;
  prover: Prover;
  recovery: Recovery;
  storage: Storage;
  /** Gets a new hidden account the money for its fees. Never from a known wallet. */
  payFees(address: string): Promise<void>;
}

/** A key held by the app as a `Signer`. */
export function keySigner(key: Keypair, passphrase: string): Signer {
  return {
    address: key.publicKey(),
    async sign(transactionXdr) {
      const transaction = TransactionBuilder.fromXDR(transactionXdr, passphrase);
      transaction.sign(key);
      return transaction.toXDR();
    },
  };
}

/** What this device remembers of one phrase. */
interface Remembered {
  /** No number below this one is free for a deposit. */
  next: number;
  /** By market: the numbers of the notes a `fund` that has not finished is moving. */
  moves: Record<string, number[]>;
}

const u32 = (n: number) => nativeToScVal(n, { type: "u32" });
const bytes = (b: Uint8Array) => nativeToScVal(b, { type: "bytes" });
const address = (a: string) => new Address(a).toScVal();
const whole = (n: number, least: number) => {
  if (!Number.isSafeInteger(n) || n < least) throw new ExchangeError("bad-input");
};

export function chainVault({
  chain,
  passphrase,
  vaultId,
  prover,
  recovery,
  storage,
  payFees,
}: ChainVaultOptions): Vault {
  const view = async <T>(method: string, args: xdr.ScVal[] = []) =>
    (await chain.view(vaultId, method, args)) as T;
  const mine = () => keysOf(recovery.phrase(), passphrase, vaultId);

  const tree = createTree(prover.parent);
  /** Where each leaf sits in the tree. */
  const positions = new Map<string, number>();
  let syncing: Promise<unknown> = Promise.resolve();

  /** Reads the leaves added since the last time; one reader at a time, so none is added twice. */
  function sync(): Promise<void> {
    const done = syncing.then(async () => {
      for (;;) {
        const from = tree.count();
        const page = (await view<Uint8Array[]>("leaves", [u32(from), u32(PAGE)])).map(
          (l) => new Uint8Array(l),
        );
        page.forEach((leaf, i) => {
          positions.set(bytesToHex(leaf), from + i);
        });
        tree.append(page);
        if (page.length < PAGE) return;
      }
    });
    syncing = done.catch(() => {});
    return done;
  }

  /** Hashes of a note, computed once. */
  const hashes = new Map<string, Promise<Uint8Array>>();
  function hashOf(kind: "leaf" | "nullifier", keys: Keys, number: number) {
    const name = `${kind}/${keys.id}/${number}`;
    let hash = hashes.get(name);
    if (!hash) {
      hash = prover[kind](keys.noteSecret(number));
      hashes.set(name, hash);
      hash.catch(() => hashes.delete(name));
    }
    return hash;
  }

  const recordKey = (keys: Keys) => `vault:${JSON.stringify([passphrase, vaultId, keys.id])}`;
  const read = (keys: Keys): Remembered =>
    JSON.parse(storage.getItem(recordKey(keys)) ?? '{"next":0,"moves":{}}');
  /** Read, change and write without waiting in between, so that two calls cannot undo each other. */
  function write(keys: Keys, change: (record: Remembered) => void) {
    const record = read(keys);
    change(record);
    storage.setItem(recordKey(keys), JSON.stringify(record));
  }

  /** The numbers of the own notes on chain, spent or not, each with its place in the tree. */
  async function find(keys: Keys) {
    await sync();
    const found = new Map<number, number>();
    const recorded = read(keys).next;
    let next = recorded;
    for (let number = 0; number < next + GAP; number++) {
      const at = positions.get(bytesToHex(await hashOf("leaf", keys, number)));
      if (at === undefined) continue;
      found.set(number, at);
      next = Math.max(next, number + 1);
    }
    return { found, next };
  }

  /** A note once spent stays spent, so only the others are asked about again. */
  const gone = new Set<string>();
  async function spent(keys: Keys, number: number) {
    const nullifier = await hashOf("nullifier", keys, number);
    const name = bytesToHex(nullifier);
    if (gone.has(name)) return true;
    const answer = await view<boolean>("spent", [bytes(nullifier)]);
    if (answer) gone.add(name);
    return answer;
  }

  async function unspent(keys: Keys) {
    const { found } = await find(keys);
    const left = await Promise.all(
      [...found].map(async (note) => ((await spent(keys, note[0])) ? null : note)),
    );
    return new Map(left.filter((note) => note !== null));
  }

  async function exists(who: string) {
    try {
      await chain.server.getAccount(who);
      return true;
    } catch (cause) {
      if (cause instanceof Error && cause.message.startsWith("Account not found")) return false;
      throw new ExchangeError("offline", { cause });
    }
  }

  const hiddenKey = (keys: Keys, marketId: number) => {
    whole(marketId, 0);
    // The SDK's types ask for a Buffer; any 32 bytes do.
    return Keypair.fromRawEd25519Seed(keys.accountSeed(marketId) as Buffer);
  };

  /** Moves that stopped with an error in this page, which may be asked for again. */
  const failed = new Set<string>();

  return {
    crowd: () => view<number>("count"),

    // No phrase, no notes: asking must not make one.
    notes: async () => (recovery.exists() ? (await unspent(mine())).size : 0),

    account: async (marketId) => keySigner(hiddenKey(mine(), marketId), passphrase),

    async deposit(from, count) {
      whole(count, 1);
      if (count > MOST_AT_ONCE) throw new ExchangeError("bad-input");
      const keys = mine();
      for (;;) {
        const { next } = await find(keys);
        const leaves = await Promise.all(
          Array.from({ length: count }, (_, i) => hashOf("leaf", keys, next + i)),
        );
        try {
          const args = [address(from.address), xdr.ScVal.scvVec(leaves.map(bytes))];
          await chain.invoke(from, vaultId, "deposit", args, DEPOSIT);
        } catch (error) {
          // Refused without charge. If another tab or device took a number first, take later ones.
          if (!(error instanceof ExchangeError && error.refusal === "bad-input")) throw error;
          await sync();
          if (leaves.some((leaf) => positions.has(bytesToHex(leaf)))) continue;
          throw error;
        }
        write(keys, (r) => {
          r.next = Math.max(r.next, next + count);
        });
        return;
      }
    },

    async fund(marketId, count, onStep) {
      whole(count, 1);
      const keys = mine();
      const key = hiddenKey(keys, marketId);
      const hidden = keySigner(key, passphrase);
      const name = `${keys.id}/${marketId}`;

      const left = await unspent(keys);
      const { moves } = read(keys);
      const job = moves[marketId] ?? [];
      // A job with every note gone is over, unless this page saw it stop: the answer about the last
      // note may be what was lost, and then the same request must move nothing again.
      const underWay = failed.has(name) || job.some((number) => left.has(number));
      // An unfinished job is finished, and only what `count` asks beyond its size is added.
      const kept = underWay ? job : [];
      const extra = Math.max(0, count - kept.length);
      const busy = new Set(Object.values(moves).flat());
      const free = [...left.keys()].filter((number) => !kept.includes(number));
      // Notes of other markets' jobs last.
      free.sort((a, b) => Number(busy.has(a)) - Number(busy.has(b)) || a - b);
      if (free.length < extra) throw new ExchangeError("not-enough-money");
      const numbers = [...kept, ...free.slice(0, extra)];

      // Before anything is sent: a reload must know which notes were under way.
      write(keys, (r) => {
        r.moves[marketId] = numbers;
      });
      try {
        const todo = numbers.flatMap((number, i) => {
          const at = left.get(number);
          // Numbered within `count`, which after a reload is less than the job.
          const step = Math.max(1, i + 1 - Math.max(0, numbers.length - count));
          return at === undefined ? [] : [{ number, at, step }];
        });
        if (todo.length && !(await exists(hidden.address))) {
          await payFees(hidden.address).catch(async (error) => {
            // Another tab may have been first.
            if (!(await exists(hidden.address))) throw error;
          });
        }
        const context = new Uint8Array(await view<Uint8Array>("context", [address(hidden.address)]));
        for (const { number, at, step } of todo) {
          onStep("proving", step);
          // The newest root: it says the least about when the note went in.
          await sync();
          const { siblings } = await tree.path(at);
          const { publics, proof } = await prover.prove(keys.noteSecret(number), at, siblings, context);
          onStep("sending", step);
          try {
            const args = [address(hidden.address), bytes(publics), bytes(proof)];
            await chain.invoke(hidden, vaultId, "spend", args);
          } catch (error) {
            // Spent after all: the answer got lost, or another tab moved it.
            if (!(await spent(keys, number))) throw error;
          }
        }
      } catch (error) {
        failed.add(name);
        throw error;
      }
      failed.delete(name);
      write(keys, (r) => {
        delete r.moves[marketId];
      });
    },
  };
}
