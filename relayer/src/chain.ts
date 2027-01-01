/** The relayer's calls over Stellar RPC. The app has a client of its own, which asks wallets to sign. */
import {
  Account,
  BASE_FEE,
  Keypair,
  Operation,
  rpc,
  type Transaction,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";

export interface Network {
  rpcUrl: string;
  passphrase: string;
}

/** Why it did not do what it was asked. The app puts these into words in `web/src/session/refusals.ts`. */
export type Refusal =
  | "bad-input"
  | "wrong-signer"
  /** The sequence number in the request was used meanwhile: sign again. */
  | "busy"
  /** The account did not come out of this relayer, so it pays for itself. */
  | "yourself"
  | "no-fees"
  | "offline"
  /** Sent, and the node never said whether it went through: it may still. */
  | "unconfirmed"
  /** Others changed the same thing first, each time it was tried. */
  | "outrun"
  | "unknown";

export class Denied extends Error {
  readonly refusal: Refusal;
  constructor(refusal: Refusal, options?: ErrorOptions) {
    super(refusal, options);
    this.refusal = refusal;
  }
}
export function deny(refusal: Refusal, cause?: unknown): never {
  throw new Denied(refusal, { cause });
}

/** An RPC answer that is an error object came from a server; an Error means we never got one. */
export async function ask<T>(request: Promise<T>): Promise<T> {
  try {
    return await request;
  } catch (cause) {
    deny(cause instanceof Error ? "offline" : "unknown", cause);
  }
}

const sleep = (ms: number) => new Promise((go) => setTimeout(go, ms));
/** Simulating needs a source account that signs nothing and need not exist. */
const NOBODY = Keypair.fromRawEd25519Seed(Buffer.alloc(32)).publicKey();

/** `sign` signs a transaction of `own`, or throws if it costs too much. */
export function chainClient({ rpcUrl, passphrase }: Network, own: string, sign: (tx: Transaction) => void) {
  const server = new rpc.Server(rpcUrl, { allowHttp: rpcUrl.startsWith("http:") });

  /** Null if the account was never funded. */
  async function sequenceOf(address: string) {
    const accountId = Keypair.fromPublicKey(address).xdrPublicKey();
    const key = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId }));
    const entry = (await ask(server.getLedgerEntries(key))).entries[0]?.val;
    return entry?.type === "account" ? entry.value.seqNum.toString() : null;
  }

  const build = (source: Account, fee = BASE_FEE) =>
    new TransactionBuilder(source, { fee, networkPassphrase: passphrase }).setTimeout(300);

  /** Refuses what the contract would refuse, at no cost. */
  async function simulate(
    contract: string,
    method: string,
    args: xdr.ScVal[],
    source = new Account(NOBODY, "0"),
  ) {
    const operation = Operation.invokeContractFunction({ contract, function: method, args, auth: [] });
    const tx = build(source).addOperation(operation).build();
    const simulation = await ask(server.simulateTransaction(tx));
    if (rpc.Api.isSimulationError(simulation)) deny("unknown", simulation.error);
    return { tx, simulation };
  }

  /** Signs and sends. Resolves to whether it succeeded, null if its sequence number was used meanwhile. */
  async function submit(tx: Transaction): Promise<boolean | null> {
    sign(tx);
    const hash = Buffer.from(tx.hash()).toString("hex");
    // A lost answer leaves open whether it arrived. It counts once however often it is sent.
    for (let lost = 0; ; lost++) {
      if (lost === 4) deny("unconfirmed");
      if (lost) await sleep(1000);
      const sent = await server.sendTransaction(tx).catch(() => null);
      if (!sent || (lost && sent.status === "TRY_AGAIN_LATER")) continue;
      if (sent.status === "PENDING" || sent.status === "DUPLICATE") break;
      const why = sent.errorResult?.result.type;
      // After a lost answer it may be this very transaction that used the sequence number.
      if (why === "txBadSeq" && lost) break;
      if (sent.status === "TRY_AGAIN_LATER" || why === "txBadSeq") return null;
      deny(why === "txInsufficientBalance" ? "no-fees" : "unknown", sent);
    }
    const until = Number(tx.timeBounds?.maxTime);
    for (;;) {
      const answer = await server.getTransaction(hash).catch(() => null);
      if (answer && answer.status !== "NOT_FOUND") return answer.status === "SUCCESS";
      // No ledger can take it any more: nothing happened.
      if (answer && Number(answer.latestLedgerCloseTime) > until) deny("unknown");
      // Our clock may be ahead of the ledgers'.
      if (Date.now() / 1000 > until + 60) deny("unconfirmed");
      await sleep(1000);
    }
  }

  /** Calls a contract that asks for nobody's approval, and waits until the change can be read back. */
  async function invoke(contract: string, method: string, args: xdr.ScVal[]) {
    for (let left = 2; ; left--) {
      const source = async () => new Account(own, (await sequenceOf(own)) ?? deny("no-fees"));
      const { tx, simulation } = await simulate(contract, method, args, await source());
      if (rpc.Api.isSimulationRestore(simulation)) {
        const { minResourceFee, transactionData } = simulation.restorePreamble;
        const restore = build(await source(), String(Number(BASE_FEE) + Number(minResourceFee)))
          .setSorobanData(transactionData.build())
          .addOperation(Operation.restoreFootprint({}))
          .build();
        if (!(await submit(restore))) deny("unknown");
        continue;
      }
      const done = await submit(rpc.assembleTransaction(tx, simulation).build());
      if (done) return;
      // It passed when simulated, so somebody else got in first. Nothing happened: try afresh.
      if (left <= 0) deny(done === null ? "unknown" : "outrun");
      // Give the earlier transaction the time of a ledger to land.
      if (done === null) await sleep(6000);
    }
  }

  return { server, sequenceOf, simulate, invoke };
}
