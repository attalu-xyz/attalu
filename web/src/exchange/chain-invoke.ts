/** Calls to contracts over Stellar RPC, for the market adapter and the vault adapter. */
import {
  Account,
  BASE_FEE,
  Contract,
  Keypair,
  Operation,
  rpc,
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
   * `who` pays the fee and is the only one who may be asked to sign. Resolves once the change
   * can be read back. Calls of one signer wait for each other, as each needs the next sequence.
   */
  invoke(
    who: Signer,
    contract: string,
    method: string,
    args: xdr.ScVal[],
    refusals?: Refusals,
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

/** Reads need a source account that signs nothing and need not exist. */
const NOBODY = Keypair.fromRawEd25519Seed(new Uint8Array(32)).publicKey();

export function chainClient({ rpcUrl, passphrase }: Network): Chain {
  const server = new rpc.Server(rpcUrl, { allowHttp: rpcUrl.startsWith("http:") });
  const reading = atMost(8);
  const turns = new Map<string, Promise<unknown>>();

  const build = (source: Account, fee = BASE_FEE) =>
    // Long enough for a person to read what their wallet shows.
    new TransactionBuilder(source, { fee, networkPassphrase: passphrase }).setTimeout(300);
  const call = (source: Account, contract: string, method: string, args: xdr.ScVal[]) =>
    build(source)
      .addOperation(new Contract(contract).call(method, ...args))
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
    const until = Number(tx.timeBounds?.maxTime);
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
    const sent = await ask(server.sendTransaction(signed));
    if (sent.status !== "PENDING" && sent.status !== "DUPLICATE") {
      const why = sent.errorResult?.result.type;
      if (sent.status === "TRY_AGAIN_LATER" || why === "txBadSeq") return null;
      throw new ExchangeError(why === "txInsufficientBalance" ? "not-enough-money" : "unknown", {
        cause: sent,
      });
    }
    return outcome(sent.hash, signed);
  }

  async function send(
    who: Signer,
    contract: string,
    method: string,
    args: xdr.ScVal[],
    refusals: Refusals,
    again = 2,
  ): Promise<unknown> {
    const seq = await sequence(who.address);
    const source = () => new Account(who.address, seq);
    const tx = call(source(), contract, method, args);
    const simulation = await simulate(tx, refusals);

    if (rpc.Api.isSimulationRestore(simulation)) {
      const { minResourceFee, transactionData } = simulation.restorePreamble;
      const restore = build(source(), String(Number(BASE_FEE) + Number(minResourceFee)))
        .setSorobanData(transactionData.build())
        .addOperation(Operation.restoreFootprint({}))
        .build();
      if ((await submit(who, restore))?.status !== "SUCCESS") throw new ExchangeError("unknown");
      return send(who, contract, method, args, refusals, again);
    }
    // Somebody else would have to sign too: this is not theirs to do.
    if (simulation.result?.auth.some((a) => a.credentials.type !== "sorobanCredentialsSourceAccount")) {
      throw new ExchangeError("declined");
    }

    const done = await submit(who, rpc.assembleTransaction(tx, simulation).build());
    if (done?.status === "SUCCESS") return done.returnValue && scValToNative(done.returnValue);
    // Its time ran out before a ledger took it: nothing happened.
    if (done?.status === "NOT_FOUND") throw new ExchangeError("unknown", { cause: done });
    // Give the earlier one the time of a ledger to land.
    if (!done) await new Promise((go) => setTimeout(go, 6000));
    // Else it passed when simulated, so somebody else got in first: order and market numbers are
    // shared by all, and the footprint names the next one. Nothing happened, so try afresh, which
    // also says what stands in the way if something now does.
    // shortcut: a wallet asks its owner again; name a few numbers ahead in the footprint if that annoys.
    if (again > 0) return send(who, contract, method, args, refusals, again - 1);
    throw new ExchangeError("unknown", { cause: done });
  }

  return {
    server,
    sequenceOf,
    view: (contract, method, args = [], refusals = {}) =>
      reading(async () => {
        const simulation = await simulate(call(new Account(NOBODY, "0"), contract, method, args), refusals);
        const value = simulation.result?.retval;
        return value && scValToNative(value);
      }),
    invoke: (who, contract, method, args, refusals = {}) => {
      const run = Promise.allSettled([turns.get(who.address)]).then(() =>
        send(who, contract, method, args, refusals),
      );
      turns.set(who.address, run);
      return run;
    },
  };
}
