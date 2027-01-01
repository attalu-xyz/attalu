/**
 * `Vault` on `contracts/vault`. The phrase stays on this device; the chain gets leaves, proofs and
 * nullifiers. The chain is the record of the notes; what is stored here only says what was under way.
 */
import { bytesToHex } from "@noble/hashes/utils.js";
import { Address, Keypair, nativeToScVal, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import type { Chain, Refusals } from "../exchange/chain-invoke";
import { ExchangeError, type Signer, type Usd } from "../exchange/exchange";
import { accountOf } from "./account";
import type { Prover } from "./prover/client";
import { createTree } from "./prover/tree";
import { type Keys, keysOf } from "./recovery";
import type { Relayer } from "./relayer";
import { MOST_NOTES, NOTE, type Recovery, type Vault } from "./vault";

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
  /** The contract that opens hidden accounts. */
  accountsId: string;
  prover: Prover;
  recovery: Recovery;
  storage: Storage;
  /** Gets the account that pays for a new hidden one its money. Never from a known wallet. */
  payFees(address: string): Promise<void>;
  /** Pays the fees instead, and then no account needs money of its own. */
  relayer?: Relayer;
  /** The balance of `who` in market `marketId`, as the node has it now. */
  balance(who: string, marketId: number): Promise<Usd>;
}

/** A key held by the app as a `Signer`. */
export function keySigner(key: Keypair, passphrase: string, relay?: Signer["relay"]): Signer {
  return {
    relay,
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
  accountsId,
  prover,
  recovery,
  storage,
  payFees,
  relayer,
  balance,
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

  /** The relayer may ask another node than ours: waits until ours has the spend and the account, too. */
  async function landed(keys: Keys, number: number, who: string) {
    for (let left = 30; !((await spent(keys, number)) && (await exists(who))); left--) {
      if (!left) throw new ExchangeError("unconfirmed");
      await new Promise((go) => setTimeout(go, 500));
    }
  }

  const exists = async (who: string) => (await chain.sequenceOf(who)) !== null;

  // shortcut: without Web Locks (plain HTTP off localhost) two tabs at once can count one note twice; serve HTTPS.
  const alone = <T>(name: string, task: () => Promise<T>): Promise<T> =>
    typeof navigator !== "undefined" && navigator.locks ? navigator.locks.request(name, task) : task();

  // The SDK's types ask for a Buffer; any 32 bytes do.
  const ed25519 = (seed: Uint8Array) =>
    keySigner(Keypair.fromRawEd25519Seed(seed as Buffer), passphrase, relayer?.pay);

  /** The hidden account of a market, and who sends its notes and pays. */
  async function makeHidden(keys: Keys, marketId: number): Promise<{ hidden: Signer; payer: Signer }> {
    // An account from before ML-DSA keeps its market: its bets and tickets cannot move to another.
    const old = ed25519(keys.oldAccountSeed(marketId));
    if (await exists(old.address)) return { hidden: old, payer: old };

    const payer = ed25519(keys.feeSeed(marketId));
    const { address, publicKey, approve } = accountOf(keys.accountSeed(marketId), passphrase, accountsId);
    let opened = false;
    async function open() {
      if (opened) return;
      const key = [bytes(publicKey)];
      if (!(await chain.view(accountsId, "is_open", key))) await chain.invoke(payer, accountsId, "open", key);
      opened = true;
    }
    const hidden = { ...payer, address, contract: { source: payer.address, approve, open } };
    return { hidden, payer };
  }
  const accounts = new Map<string, ReturnType<typeof makeHidden>>();
  async function hiddenOf(keys: Keys, marketId: number) {
    whole(marketId, 0);
    const name = `${keys.id}/${marketId}`;
    let made = accounts.get(name);
    if (!made) {
      made = makeHidden(keys, marketId);
      accounts.set(name, made);
      made.catch(() => accounts.delete(name));
    }
    return made;
  }

  return {
    crowd: () => view<number>("count"),

    // No phrase, no notes: asking must not make one.
    notes: async () => (recovery.exists() ? (await unspent(mine())).size : 0),

    account: async (marketId) => (await hiddenOf(mine(), marketId)).hidden,

    async deposit(from, count) {
      whole(count, 1);
      if (count > MOST_NOTES) throw new ExchangeError("bad-input");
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

    async fund(marketId, count, onStep, again = false, seen?: Usd) {
      whole(count, 1);
      const keys = mine();
      // One at a time in all tabs, so that each sees which notes the others spent.
      return alone(recordKey(keys), async () => {
        const { hidden, payer } = await hiddenOf(keys, marketId);

        const left = await unspent(keys);
        const { moves } = read(keys);
        const job = moves[marketId] ?? [];
        // Tried again, the job is what `count` asked for, spent notes too: the answer about its last note
        // may be what was lost, and then nothing must move again. Else `count` is what the balance still
        // lacks, as after a reload or a changed order, and the job's unspent notes go first.
        const kept = again ? job : job.filter((number) => left.has(number));
        // Read after the notes: a note seen spent above has its money in here. What came since the
        // screen looked is not asked for again, as when a spend landed while the page reloaded.
        const arrived = again || seen === undefined ? 0n : (await balance(hidden.address, marketId)) - seen;
        const wanted = Math.max(0, count - Math.max(0, Number(arrived / NOTE)));
        const busy = new Set(Object.values(moves).flat());
        const free = [...left.keys()].filter((number) => !kept.includes(number));
        // Notes of other markets' jobs last.
        free.sort((a, b) => Number(busy.has(a)) - Number(busy.has(b)) || a - b);
        const size = again ? Math.max(count, job.length) : wanted;
        const numbers = [...kept, ...free].slice(0, size);
        if (numbers.length < size) throw new ExchangeError("not-enough-money");

        // Before anything is sent: a reload must know which notes were under way.
        write(keys, (r) => {
          r.moves[marketId] = numbers;
        });
        const todo = numbers.flatMap((number, i) => {
          const at = left.get(number);
          // Numbered within `count`, which a job another tab wrote may exceed.
          const step = Math.max(1, i + 1 - Math.max(0, numbers.length - count));
          return at === undefined ? [] : [{ number, at, step }];
        });
        if (!relayer && todo.length && !(await exists(payer.address))) {
          await payFees(payer.address).catch(async (error) => {
            // Another tab may have been first.
            if (!(await exists(payer.address))) throw error;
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
            if (relayer) {
              await relayer.spend(hidden.address, payer, { publics, proof });
              await landed(keys, number, payer.address);
            } else {
              const args = [address(hidden.address), bytes(publics), bytes(proof)];
              await chain.invoke(payer, vaultId, "spend", args);
            }
          } catch (error) {
            // Spent after all: the answer got lost, or another tab moved it here; not if that tab was
            // moving it to another market.
            const elsewhere = Object.entries(read(keys).moves).some(
              ([id, numbers]) => id !== String(marketId) && numbers.includes(number),
            );
            if (elsewhere || !(await spent(keys, number))) {
              // It may still land, and yet trying again is safe: a note moves once however often it is sent.
              const open = error instanceof ExchangeError && error.refusal === "unconfirmed";
              throw open ? new ExchangeError("offline", { cause: error }) : error;
            }
          }
        }
        write(keys, (r) => {
          delete r.moves[marketId];
        });
      });
    },
  };
}
