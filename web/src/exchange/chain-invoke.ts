/** Calls to contracts over Stellar RPC, for the market adapter and the vault adapter. */
import { bytesToHex } from "@noble/hashes/utils.js";
import {
  Account,
  Address,
  authorizeEntry,
  BASE_FEE,
  Keypair,
  Operation,
  rpc,
  type SorobanDataBuilder,
  scValToNative,
  type Transaction,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";
import { ExchangeError, type Refusal, type Signer } from "./exchange";

export interface Network {
  rpcUrl: string;
  passphrase: string;
}
/** What each of a contract's error numbers means for the call at hand. Others become "unknown". */
export type Refusals = Record<number, Refusal>;

export interface Chain {
  server: rpc.Server;
  /** The account's sequence number, null if it was never funded. Rejects "offline" if the node cannot say. */
  sequenceOf(address: string): Promise<string | null>;
  /** Reads by simulation; at most eight at a time. Resolves to the value as plain JavaScript. */
  view(contract: string, method: string, args?: xdr.ScVal[], refusals?: Refusals): Promise<unknown>;
  /**
   * `who` pays the fee, unless it has a `relay`, and is the only one who may be asked to sign. Resolves
   * once the change can be read back. Calls of one signer wait for each other, as each needs the next sequence.
   * `counted` names a key `[name, n]` whose numbers all callers take from one counter.
   */
  invoke(
    who: Signer,
    contract: string,
    method: string,
    args: xdr.ScVal[],
    refusals?: Refusals,
    counted?: string,
  ): Promise<unknown>;
}

/** An RPC answer that is an error object came from a server; an Error means we never got one. */
export async function ask<T>(request: Promise<T>): Promise<T> {
  try {
    return await request;
  } catch (cause) {
    throw new ExchangeError(cause instanceof Error ? "offline" : "unknown", { cause });
  }
}

function atMost(max: number) {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async <T>(task: () => Promise<T>): Promise<T> => {
    if (running < max) running++;
    else await new Promise<void>((go) => waiting.push(go));
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running--;
    }
  };
}

function refused(error: string, refusals: Refusals): ExchangeError {
  const code = /Error\(Contract, #(\d+)\)/.exec(error)?.[1];
  return new ExchangeError(refusals[Number(code)] ?? "unknown", { cause: new Error(error) });
}

/**
 * Numbers of a counter that others may take before a call lands. A bid with ten fills writes about 52
 * entries; mainnet allows 200 writes and 400 entries in all (soroban-sdk 30.1, snapshot of 2026-07-10).
 */
const AHEAD = 10;

/**
 * Adds the next `AHEAD` numbers of `name` after the one the simulation creates, so that a call still
 * lands when somebody else took that number first, and pays for them. Only a created key counts: the
 * others it names are orders it meets, and the numbers after those belong to orders that wait. A call
 * that creates none, such as a bid filled at once, gets nothing added. Each added key may be read and
 * written; mainnet charges 1,563 and 2,500 stroops for that, and some instructions.
 */
function reserve(
  data: SorobanDataBuilder,
  changes: rpc.Api.LedgerEntryChange[] | undefined,
  contract: string,
  name: string,
) {
  const numbers = (changes ?? []).flatMap(({ key, before }) => {
    if (before !== null) return [];
    if (key.type !== "contractData" || Address.fromScAddress(key.value.contract).toString() !== contract) {
      return [];
    }
    const value = scValToNative(key.value.key);
    return Array.isArray(value) && value[0] === name ? [Number(value[1])] : [];
  });
  if (!numbers.length) return;
  const last = Math.max(...numbers);
  const ahead = Array.from({ length: AHEAD }, (_, i) =>
    xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({
        contract: new Address(contract).toScAddress(),
        key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(name), xdr.ScVal.scvU32(last + 1 + i)]),
        durability: xdr.ContractDataDurability.persistent,
      }),
    ),
  );
  const { resources, resourceFee } = data.build();
  data
    .appendFootprint([], ahead)
    .setResources(resources.instructions + AHEAD * 100_000, resources.diskReadBytes, resources.writeBytes)
    .setResourceFee(resourceFee + BigInt(AHEAD * 10_000));
}

/**
 * For how many ledgers a contract's approval holds, 2.5 minutes of 5 seconds each. Everybody can read it in
 * a call that failed, and send it again.
 */
const APPROVED = 30;
interface Approval {
  entry: xdr.SorobanAuthorizationEntry;
  until: number;
}

/**
 * Whether `entry` asks the contract `who` to approve the call in `tx`. The entry comes from the node, which
 * could ask for another call; what it names inside this one only works if the called contract does it.
 */
function asksFor(tx: Transaction, { address }: Signer, entry: xdr.SorobanAuthorizationEntry) {
  const { credentials, rootInvocation } = entry;
  const [op] = tx.operations;
  return (
    (credentials.type === "sorobanCredentialsAddress" ||
      credentials.type === "sorobanCredentialsAddressV2") &&
    Address.fromScAddress(credentials.value.address).toString() === address &&
    op?.type === "invokeHostFunction" &&
    op.func.type === "hostFunctionTypeInvokeContract" &&
    rootInvocation.function.type === "sorobanAuthorizedFunctionTypeContractFn" &&
    rootInvocation.function.value.toXDR("base64") === op.func.invokeContract.toXDR("base64")
  );
}

/** Reads need a source account that signs nothing and need not exist. */
const NOBODY = Keypair.fromRawEd25519Seed(new Uint8Array(32)).publicKey();

export function chainClient({ rpcUrl, passphrase }: Network): Chain {
  const server = new rpc.Server(rpcUrl, { allowHttp: rpcUrl.startsWith("http:") });
  const reading = atMost(8);
  const turns = new Map<string, Promise<unknown>>();

  const build = (source: Account, fee = BASE_FEE) =>
    // Long enough for a person to read what their wallet shows.
    new TransactionBuilder(source, { fee, networkPassphrase: passphrase }).setTimeout(300);
  const call = (
    source: Account,
    contract: string,
    method: string,
    args: xdr.ScVal[],
    auth: xdr.SorobanAuthorizationEntry[] = [],
  ) =>
    build(source)
      .addOperation(Operation.invokeContractFunction({ contract, function: method, args, auth }))
      .build();

  async function simulate(tx: Transaction, refusals: Refusals) {
    const simulation = await ask(server.simulateTransaction(tx));
    if (rpc.Api.isSimulationError(simulation)) throw refused(simulation.error, refusals);
    return simulation;
  }

  // Not `server.getAccount`: it says "Account not found" for a network that cannot be reached, too.
  async function sequenceOf(address: string) {
    const accountId = Keypair.fromPublicKey(address).xdrPublicKey();
    const key = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId }));
    const entry = (await ask(server.getLedgerEntries(key))).entries[0]?.val;
    return entry?.type === "account" ? entry.value.seqNum.toString() : null;
  }
  async function sequence(address: string): Promise<string> {
    const seq = await sequenceOf(address);
    // An account that was never funded cannot pay a fee.
    if (seq === null) throw new ExchangeError("not-enough-money");
    return seq;
  }

  /**
   * Asks until the transaction is in a ledger, or no ledger can take it any more: then the answer is
   * NOT_FOUND. A lost answer says nothing, so only the time bound ends the asking.
   */
  async function outcome(hash: string, tx: Transaction) {
    // Ours always has a bound; one a wallet dropped would let the asking go on for ever.
    const until = Number(tx.timeBounds?.maxTime) || Math.floor(Date.now() / 1000) + 300;
    for (;;) {
      try {
        const answer = await server.getTransaction(hash);
        if (answer.status !== "NOT_FOUND" || Number(answer.latestLedgerCloseTime) > until) return answer;
      } catch {}
      // Our clock may be ahead of the ledgers'; past this the node has stayed silent for long.
      if (Date.now() / 1000 > until + 60) throw new ExchangeError("unconfirmed");
      await new Promise((go) => setTimeout(go, 1000));
    }
  }

  /** Null when an earlier transaction of `who` is still on its way, from another tab or before a reload. */
  async function submit(who: Signer, tx: Transaction) {
    let signedXdr: string;
    try {
      signedXdr = await who.sign(tx.toXDR());
    } catch (cause) {
      throw cause instanceof ExchangeError ? cause : new ExchangeError("declined", { cause });
    }
    const signed = TransactionBuilder.fromXDR(signedXdr, passphrase) as Transaction;
    const relayed = (await who.relay?.(signedXdr)) ?? "yourself";
    if (relayed === "busy") return null;
    // A fee-bump is found by the hash of the transaction inside it, too.
    const hash = bytesToHex(signed.hash());
    if (relayed === "sent") return outcome(hash, signed);
    // A lost answer leaves open whether it arrived, and a new transaction could do the same twice. This one
    // counts once however often it is sent.
    for (let lost = 0; lost < 4; lost++) {
      if (lost) await new Promise((go) => setTimeout(go, 1000));
      const sent = await server.sendTransaction(signed).catch(() => null);
      if (!sent || (lost && sent.status === "TRY_AGAIN_LATER")) continue;
      if (sent.status === "PENDING" || sent.status === "DUPLICATE") return outcome(hash, signed);
      const why = sent.errorResult?.result.type;
      // After a lost answer it may be this very transaction that used the sequence number.
      if (why === "txBadSeq" && lost) return outcome(hash, signed);
      if (sent.status === "TRY_AGAIN_LATER" || why === "txBadSeq") return null;
      throw new ExchangeError(why === "txInsufficientBalance" ? "not-enough-money" : "unknown", {
        cause: sent,
      });
    }
    throw new ExchangeError("unconfirmed");
  }

  async function send(
    who: Signer,
    contract: string,
    method: string,
    args: xdr.ScVal[],
    refusals: Refusals,
    counted?: string,
    again = 2,
    approval?: Approval,
  ): Promise<unknown> {
    const sender = who.contract?.source ?? who.address;
    const seq = await sequence(sender);
    const source = () => new Account(sender, seq);
    const tx = call(source(), contract, method, args, approval && [approval.entry]);
    const simulation = await simulate(tx, refusals);

    if (rpc.Api.isSimulationRestore(simulation)) {
      const { minResourceFee, transactionData } = simulation.restorePreamble;
      const restore = build(source(), String(Number(BASE_FEE) + Number(minResourceFee)))
        .setSorobanData(transactionData.build())
        .addOperation(Operation.restoreFootprint({}))
        .build();
      if ((await submit(who, restore))?.status !== "SUCCESS") throw new ExchangeError("unknown");
      return send(who, contract, method, args, refusals, counted, again, approval);
    }
    const needed = simulation.result?.auth ?? [];
    if (who.contract && !approval && needed.length) {
      const [asked] = needed;
      // One approval for one call: a second could be used to make the call twice.
      if (!asked || needed.length > 1 || !asksFor(tx, who, asked)) throw new ExchangeError("declined");
      const { approve } = who.contract;
      const until = simulation.latestLedger + APPROVED;
      const sign = async (_: unknown, payload: Uint8Array) => ({
        signatureScVal: xdr.ScVal.scvBytes(approve(payload)),
      });
      const entry = await authorizeEntry(asked, sign, until, passphrase);
      // Afresh: only now does the node count what checking the approval takes.
      return send(who, contract, method, args, refusals, counted, again, { entry, until });
    }
    // Somebody else would have to sign too: this is not theirs to do.
    if (!who.contract && needed.some((a) => a.credentials.type !== "sorobanCredentialsSourceAccount")) {
      throw new ExchangeError("declined");
    }

    if (counted) reserve(simulation.transactionData, simulation.stateChanges, contract, counted);
    const done = await submit(who, rpc.assembleTransaction(tx, simulation).build());
    if (done?.status === "SUCCESS") return done.returnValue && scValToNative(done.returnValue);
    // Its time ran out before a ledger took it: nothing happened.
    if (done?.status === "NOT_FOUND") throw new ExchangeError("unknown", { cause: done });
    // Give the earlier one the time of a ledger to land.
    if (!done) await new Promise((go) => setTimeout(go, 6000));
    // Else it passed when simulated, so somebody else got in first: beyond the numbers `counted`
    // keeps free, or a market number. Nothing happened, so try afresh, which also says what stands
    // in the way if something now does. A wallet asks its owner again.
    if (again > 0) {
      // The same approval as long as it holds: it works once, so nobody gets the failed call through beside
      // this one.
      const holds = approval && approval.until > (await ask(server.getLatestLedger())).sequence;
      return send(who, contract, method, args, refusals, counted, again - 1, holds ? approval : undefined);
    }
    throw new ExchangeError(done ? "outrun" : "unknown", { cause: done });
  }

  return {
    server,
    sequenceOf: (address) => reading(() => sequenceOf(address)),
    view: (contract, method, args = [], refusals = {}) =>
      reading(async () => {
        const simulation = await simulate(call(new Account(NOBODY, "0"), contract, method, args), refusals);
        const value = simulation.result?.retval;
        return value && scValToNative(value);
      }),
    invoke: async (who, contract, method, args, refusals = {}, counted) => {
      await who.contract?.open();
      const sender = who.contract?.source ?? who.address;
      const run = Promise.allSettled([turns.get(sender)]).then(() =>
        send(who, contract, method, args, refusals, counted),
      );
      turns.set(sender, run);
      return run;
    },
  };
}
