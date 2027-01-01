// @vitest-environment node
/** The note bookkeeping against a pretend contract; `e2e/private-bet.spec.ts` runs the real one. */
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { Address, Keypair, nativeToScVal, scValToNative, type xdr } from "@stellar/stellar-sdk";
import { beforeEach, describe, expect, it } from "vitest";
import type { Chain } from "../exchange/chain-invoke";
import { DOLLAR, ExchangeError, type Signer } from "../exchange/exchange";
import { chainVault } from "./chain";
import type { Prover } from "./prover/client";
import { keysOf, phraseRecovery } from "./recovery";
import type { Relayer } from "./relayer";
import { describeFund } from "./vault.test";

const wallet: Signer = {
  address: "GDRXE2BQUC3AZNPVFSCEZ76NJ3WWL25FYFK6RGZGIEKWE4SOOHSUJUJ6",
  sign: async (x) => x,
};
const hash = async (...parts: Uint8Array[]) => sha256(Uint8Array.from(parts.flatMap((p) => [...p])));
const prover: Prover = {
  leaf: (sk) => hash(sk, Uint8Array.of(0)),
  nullifier: (sk) => hash(sk, Uint8Array.of(1)),
  parent: (l, r) => hash(l, r),
  prove: async (sk) => ({ publics: await prover.nullifier(sk), proof: new Uint8Array(1) }),
};

const VAULT = "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM";

/** What the pretend contract holds. */
let leaves: string[];
let spent: Set<string>;
let balances: Map<string, number>;
let accounts: Set<string>;
/** Keys whose hidden account is on chain. */
let opened: string[];
/**
 * Each entry breaks one spend: before it lands, after, with the answer lost, or because an earlier spend of
 * the note landed just before.
 */
let breaks: (undefined | "before" | "unheard" | "after" | "taken")[];
/** The next questions whether a note is spent that get no answer, once a spend has broken. */
let deaf: number;
/** The answers to the next `count` questions whether a note is spent wait for `until`. */
let stall: { count: number; until?: Promise<void> };
let steps: string[];
let items: Map<string, string>;

const chain = {
  sequenceOf: async (who: string) => (accounts.has(who) ? "1" : null),
  async view(_: string, method: string, args: xdr.ScVal[] = []) {
    const [a, b] = args.map(scValToNative);
    if (method === "count") return leaves.length;
    if (method === "is_open") return opened.includes(bytesToHex(a));
    if (method === "leaves") return leaves.slice(a, a + b).map((l) => Buffer.from(l, "hex"));
    if (method === "spent") {
      if (deaf > 0 && !breaks.length) {
        deaf--;
        throw new ExchangeError("offline");
      }
      const answer = spent.has(bytesToHex(a));
      if (stall.count > 0) {
        stall.count--;
        await stall.until;
      }
      return answer;
    }
    return new Uint8Array(36);
  },
  async invoke(who: Signer, _: string, method: string, args: xdr.ScVal[]) {
    const [first, second] = args.map(scValToNative);
    if (method === "open") {
      expect(accounts).toContain(who.address);
      opened.push(bytesToHex(first as Uint8Array));
      return;
    }
    if (method === "deposit") {
      const added = (second as Uint8Array[]).map((l) => bytesToHex(new Uint8Array(l)));
      if (added.some((l) => leaves.includes(l))) throw new ExchangeError("bad-input");
      leaves.push(...added);
      return;
    }
    const nullifier = bytesToHex(new Uint8Array(second as Uint8Array));
    const broken = breaks.shift();
    if (broken === "before") throw new ExchangeError("offline");
    // It may still land.
    if (broken === "unheard") throw new ExchangeError("unconfirmed");
    if (broken === "taken") spent.add(nullifier);
    if (spent.has(nullifier)) throw new ExchangeError("unknown");
    spent.add(nullifier);
    expect(accounts).toContain(who.address);
    balances.set(first as string, (balances.get(first as string) ?? 0) + 10);
    if (broken === "after") throw new ExchangeError("offline");
  },
} as unknown as Chain;

/** Opens the account of whoever asks, and sends their notes. */
const pays: Relayer = {
  async spend(to, payer, { publics }) {
    accounts.add(payer.address);
    await chain.invoke(payer, VAULT, "spend", [new Address(to).toScVal(), nativeToScVal(publics)]);
  },
  pay: async () => "sent",
};

function device(kept = items, relayer = pays) {
  const storage = {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
  } as Storage;
  const recovery = phraseRecovery(storage, "recovery");
  const vault = chainVault({
    chain,
    passphrase: "Test",
    vaultId: VAULT,
    accountsId: VAULT,
    prover,
    recovery,
    storage,
    relayer,
    balance: async (who) => BigInt(balances.get(who) ?? 0) * DOLLAR,
  });
  return { vault, recovery };
}

const onStep = (step: string, note: number) => steps.push(`${step} ${note}`);
const hidden = async (vault: ReturnType<typeof device>["vault"], market = 1) =>
  balances.get((await vault.account(market)).address) ?? 0;
/** The jobs a reload would find. */
const underWay = () => [...items.values()].flatMap((v) => Object.keys(JSON.parse(v).moves ?? {}));

beforeEach(() => {
  [leaves, spent, balances, accounts, opened] = [[], new Set(), new Map(), new Set(), []];
  [breaks, deaf, steps, items, stall] = [[], 0, [], new Map(), { count: 0 }];
});

describe("chain vault", () => {
  it("makes no secret by being asked", async () => {
    const { vault, recovery } = device();
    expect([await vault.notes(), await vault.crowd(), recovery.exists()]).toEqual([0, 0, false]);
  });

  it("finds its notes from the phrase alone, past a hundred leaves of others", async () => {
    for (let i = 0; i < 150; i++) leaves.push(bytesToHex(sha256(Uint8Array.of(i))));
    const first = device();
    await first.vault.deposit(wallet, 25);
    await first.vault.deposit(wallet, 2);
    expect([await first.vault.notes(), await first.vault.crowd()]).toEqual([27, 177]);

    const second = device(new Map());
    second.recovery.restore(first.recovery.phrase());
    expect(await second.vault.notes()).toBe(27);
    expect((await second.vault.account(3)).address).toBe((await first.vault.account(3)).address);
    // The next deposit starts after them.
    await second.vault.deposit(wallet, 1);
    expect([await second.vault.notes(), await first.vault.notes()]).toEqual([28, 28]);
  });

  it("leaves the spends and the fees to the relayer", async () => {
    const paid: string[] = [];
    const relayer: Relayer = {
      async spend(_, { address }, { publics }) {
        // Our node hears of the spend a little later.
        setTimeout(() => {
          spent.add(bytesToHex(publics));
          accounts.add(address);
        }, 50);
      },
      pay: async (transaction) => {
        paid.push(transaction);
        return "sent";
      },
    };
    const { vault } = device(items, relayer);
    await vault.deposit(wallet, 2);
    await vault.fund(1, 1, onStep);
    const hiddenAccount = await vault.account(1);
    expect([await vault.notes(), [...accounts], underWay()]).toEqual([
      1,
      [hiddenAccount.contract?.source],
      [],
    ]);
    await hiddenAccount.relay?.("a bid");
    expect(paid).toEqual(["a bid"]);
  });

  it("bets from an ML-DSA account, opened once, that somebody else pays for", async () => {
    const { vault } = device();
    await vault.deposit(wallet, 1);
    await vault.fund(1, 1, onStep);
    const { address, contract } = await vault.account(1);
    expect([address[0], [...accounts], await hidden(vault)]).toEqual(["C", [contract?.source], 10]);
    // The money may be there first; the account opens before its first call.
    expect(opened).toHaveLength(0);
    await contract?.open();
    await contract?.open();
    await (await device().vault.account(1)).contract?.open();
    expect(opened).toHaveLength(1);
    expect((await vault.account(2)).contract?.source).not.toBe(contract?.source);
  });

  it("keeps the Ed25519 account of a market that has one", async () => {
    const { vault, recovery } = device();
    const seed = keysOf(recovery.phrase(), "Test", VAULT).oldAccountSeed(1);
    const old = Keypair.fromRawEd25519Seed(seed as Buffer).publicKey();
    accounts.add(old);
    await vault.deposit(wallet, 1);
    await vault.fund(1, 1, onStep);
    expect([(await vault.account(1)).address, balances.get(old), [...accounts]]).toEqual([old, 10, [old]]);
    expect((await vault.account(2)).address[0]).toBe("C");
  });

  it("takes later numbers when another device was first", async () => {
    const first = device();
    first.recovery.phrase();
    const second = device(new Map(items));
    await Promise.all([first.vault.deposit(wallet, 2), second.vault.deposit(wallet, 2)]);
    expect([leaves.length, await first.vault.notes()]).toEqual([4, 4]);
  });

  it.each(["before", "unheard", "after"] as const)("resumes a spend that broke %s landing", async (when) => {
    const { vault } = device();
    await vault.deposit(wallet, 4);
    await vault.fund(1, 1, onStep);
    breaks = [undefined, when];
    steps = [];
    const run = vault.fund(1, 3, onStep);
    if (when === "after") {
      // The answer got lost, but the note is spent: it counts as moved.
      await run;
      expect(steps).toHaveLength(6);
    } else {
      await expect(run).rejects.toMatchObject({ refusal: "offline" });
      expect([await vault.notes(), await hidden(vault), underWay()]).toEqual([2, 20, ["1"]]);
      steps = [];
      await vault.fund(1, 3, onStep, true);
      expect(steps).toEqual(["proving 2", "sending 2", "proving 3", "sending 3"]);
    }
    expect([await vault.notes(), await hidden(vault), underWay()]).toEqual([0, 40, []]);
  });

  /** Two notes asked for, the second spend does not land: one is moved, one is under way. */
  async function stopped() {
    const tab = device();
    await tab.vault.deposit(wallet, 5);
    breaks = [undefined, "before"];
    await expect(tab.vault.fund(1, 2, onStep)).rejects.toThrow();
    steps = [];
    return tab;
  }

  it("moves what the screen finds missing after a reload", async () => {
    await stopped();
    const { vault } = device();
    await vault.fund(1, 1, onStep);
    // Numbered within the one note asked for.
    expect(steps).toEqual(["proving 1", "sending 1"]);
    expect([await hidden(vault), await vault.notes(), underWay()]).toEqual([20, 3, []]);
  });

  it("does not move again a note whose spend landed after the screen read the balance", async () => {
    // The first of two notes landed while the page reloaded; the screen still saw the balance before it.
    await stopped();
    const { vault } = device();
    await vault.fund(1, 2, onStep, false, 0n);
    expect([await hidden(vault), await vault.notes(), underWay()]).toEqual([20, 3, []]);
  });

  it("moves nothing when what the screen asked for has all arrived since", async () => {
    await stopped();
    const { vault } = device();
    await vault.fund(1, 1, onStep, false, 0n);
    expect([steps, await hidden(vault), await vault.notes(), underWay()]).toEqual([[], 10, 4, []]);
  });

  it("moves all a new request asks for after a reload, the job's notes first", async () => {
    await stopped();
    const { vault } = device();
    await vault.fund(1, 4, onStep);
    expect(steps.filter((s) => s.startsWith("sending"))).toEqual([
      "sending 1",
      "sending 2",
      "sending 3",
      "sending 4",
    ]);
    expect([await hidden(vault), await vault.notes(), underWay()]).toEqual([50, 0, []]);
  });

  it("moves nothing twice when the answer about the last spend was lost", async () => {
    const { vault } = device();
    await vault.deposit(wallet, 3);
    // It landed, and the question whether it did gets no answer either.
    breaks = [undefined, "after"];
    deaf = 1;
    await expect(vault.fund(1, 2, onStep)).rejects.toMatchObject({ refusal: "offline" });
    steps = [];
    await vault.fund(1, 2, onStep, true);
    expect([steps, await hidden(vault), await vault.notes(), underWay()]).toEqual([[], 20, 1, []]);
  });

  it("does not take a finished job for the next request", async () => {
    const before = device();
    await before.vault.deposit(wallet, 2);
    // The last answer got lost and the page was closed before the job was dropped.
    await before.vault.fund(1, 1, onStep);
    const [name, value] = [...items].find(([k]) => k.startsWith("vault:")) as [string, string];
    const record = JSON.parse(value);
    record.moves[1] = [0];
    items.set(name, JSON.stringify(record));
    const after = device();
    await after.vault.fund(1, 1, onStep);
    expect([await hidden(after.vault), await after.vault.notes()]).toEqual([20, 0]);
  });

  it("pays both markets when two tabs fund two markets at once", async () => {
    const first = device();
    await first.vault.deposit(wallet, 2);
    const second = device();
    // The second tab looks at the notes, then the first moves one and is done before the second goes on.
    let go = () => {};
    stall = { count: 2, until: new Promise((resolve) => (go = resolve)) };
    const late = second.vault.fund(2, 1, onStep);
    const early = first.vault.fund(1, 1, onStep);
    await new Promise((resolve) => setTimeout(resolve, 50));
    go();
    await Promise.all([late, early]);
    expect([await hidden(first.vault, 1), await hidden(first.vault, 2), await first.vault.notes()]).toEqual([
      10, 10, 0,
    ]);
  });

  it("does not count a note as moved that a stopped move to another market spent", async () => {
    const { vault } = device();
    await vault.deposit(wallet, 1);
    breaks = ["before"];
    await expect(vault.fund(1, 1, onStep)).rejects.toThrow();
    breaks = ["taken"];
    await expect(vault.fund(2, 1, onStep)).rejects.toMatchObject({ refusal: "unknown" });
  });

  it("takes two requests of two tabs at once one after the other", async () => {
    const first = device();
    await first.vault.deposit(wallet, 3);
    const second = device();
    const both = await Promise.allSettled([first.vault.fund(1, 2, onStep), second.vault.fund(1, 2, onStep)]);
    expect(both.map((r) => r.status)).toEqual(["fulfilled", "rejected"]);
    expect(both[1]).toMatchObject({ reason: { refusal: "not-enough-money" } });
    expect([await hidden(first.vault), await first.vault.notes()]).toEqual([20, 1]);
  });

  it("sends nothing for notes it does not have, or for nonsense", async () => {
    const { vault } = device();
    await vault.deposit(wallet, 1);
    await expect(vault.fund(1, 2, onStep)).rejects.toMatchObject({ refusal: "not-enough-money" });
    await expect(vault.fund(1, 0, onStep)).rejects.toMatchObject({ refusal: "bad-input" });
    for (const count of [0, 91]) {
      await expect(vault.deposit(wallet, count)).rejects.toMatchObject({ refusal: "bad-input" });
    }
    expect([steps, accounts.size, await vault.notes()]).toEqual([[], 0, 1]);
  });
});

describeFund("chain vault", async () => {
  const { vault } = device();
  return {
    vault,
    deposit: (notes) => vault.deposit(wallet, notes),
    moved: async () => (await hidden(vault)) / 10,
    breakAfter: (k) => {
      breaks = [...Array(k).fill(undefined), "before"];
    },
  };
});
