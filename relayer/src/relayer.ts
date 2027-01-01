/**
 * Pays the network for hidden accounts, so that no XLM leads from a known wallet to them: it sends their
 * notes to the vault itself, holds the reserve of their accounts and pays their calls with fee-bumps.
 * It cannot touch anybody's money: a proof works only for the account it names, and accounts sign their calls.
 * It writes down nothing about who asks.
 */
import {
  Account,
  Address,
  BASE_FEE,
  Keypair,
  nativeToScVal,
  Operation,
  StrKey,
  Transaction,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";
import { ask, chainClient, Denied, deny, type Network, type Refusal } from "./chain.ts";

export interface RelayerOptions extends Network {
  key: Keypair;
  vaultId: string;
  marketId: string;
  accountsId: string;
  /** The most it pays out in a day, reserves included, in stroops. */
  daily: bigint;
}

/** What a hidden account does in a market. Opening one and resolving it are done in public. */
const CALLS = ["bid", "cancel", "merge", "claim", "withdraw"];
/** The most the calls of one account may cost in a day, in stroops: 3 XLM, about ten bets at what the test network charged. */
const MOST = 30_000_000n;
/** Two base reserves, 1 XLM, held for every account. */
const RESERVE = 10_000_000n;

/** The body of `/spend`. The app has the same type and `openingOf` in `web/src/vault/relayer.ts`. */
interface SpendRequest {
  to: string;
  payer: string;
  /** Both in hex. */
  publics: string;
  proof: string;
  /** `openingOf` signed by `payer`, when it has no account yet. */
  opening?: string;
}

/**
 * Creates the account of `to` with no XLM, its reserve held by the relayer (CAP-33), which gets it back
 * if the account is ever merged. Both sides build it themselves, so neither signs what the other made up.
 */
function openingOf(relayer: string, sequence: string, to: string, maxTime: string, passphrase: string) {
  return new TransactionBuilder(new Account(relayer, sequence), {
    fee: BASE_FEE,
    networkPassphrase: passphrase,
    timebounds: { minTime: 0, maxTime },
  })
    .addOperation(Operation.beginSponsoringFutureReserves({ sponsoredId: to }))
    .addOperation(Operation.createAccount({ destination: to, startingBalance: "0" }))
    .addOperation(Operation.endSponsoringFutureReserves({ source: to }))
    .build();
}

function bytes(hex: string) {
  if (!/^([0-9a-f]{2})*$/i.test(hex)) deny("bad-input");
  return nativeToScVal(Buffer.from(hex, "hex"), { type: "bytes" });
}

export function relayer({ key, vaultId, marketId, accountsId, daily, ...network }: RelayerOptions) {
  const own = key.publicKey();
  const chain = chainClient(network, own, (tx) => {
    charge(BigInt(tx.fee));
    tx.sign(key);
  });

  // shortcut: counted in memory, so a restart starts the day over; the XLM in the key is the last limit.
  let day = 0;
  let paid = 0n;
  const paidFor = new Map<string, bigint>();
  function today() {
    const now = Math.floor(Date.now() / 86_400_000);
    if (now === day) return;
    day = now;
    paid = 0n;
    paidFor.clear();
  }
  function charge(stroops: bigint) {
    today();
    if (paid + stroops > daily) deny("no-fees");
    paid += stroops;
  }

  /** Creates the account of `to`, unless the sequence number in `signed` is no longer the next. */
  async function open(to: string, signed: string | undefined) {
    if (!signed) deny("busy");
    const tx = TransactionBuilder.fromXDR(signed, network.passphrase);
    const sequence = await chain.sequenceOf(own);
    if (!(tx instanceof Transaction) || !tx.timeBounds || sequence === null) deny("bad-input");
    const ours = openingOf(own, sequence, to, tx.timeBounds.maxTime, network.passphrase);
    if (Buffer.compare(ours.hash(), tx.hash())) deny("busy");
    charge(BigInt(tx.fee) + RESERVE);
    tx.sign(key);
    const sent = await ask(chain.server.sendTransaction(tx));
    if (sent.status !== "PENDING") deny(sent.status === "ERROR" ? "no-fees" : "busy");
    const done = await ask(chain.server.pollTransaction(sent.hash, { attempts: 30 }));
    if (done.status !== "SUCCESS") deny("no-fees");
  }

  async function spend({ to, payer: sender, publics, proof, opening }: SpendRequest) {
    if (!StrKey.isValidEd25519PublicKey(sender) || sender === own) deny("bad-input");
    const args = [new Address(to).toScVal(), bytes(publics), bytes(proof)];
    if ((await chain.sequenceOf(sender)) === null) {
      // Only for a note that is good now: every account it holds a reserve for has cost one.
      await chain.simulate(vaultId, "spend", args);
      await open(sender, opening);
    }
    await chain.invoke(vaultId, "spend", args);
  }

  /** Whether this relayer holds the reserve of `address`, which says that it came out of the vault. */
  async function holds(address: string) {
    const ledgerKey = xdr.LedgerKey.account(
      new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(address).xdrPublicKey() }),
    );
    // The SDK leaves out `extXdr`, which has the sponsor.
    const body = JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getLedgerEntries",
      params: { keys: [ledgerKey.toXDR("base64")] },
    });
    const request = { method: "POST", headers: { "content-type": "application/json" }, body };
    const answer = await ask(fetch(network.rpcUrl, request).then((response) => response.json()));
    const { result } = answer as { result: { entries?: { extXdr?: string }[] } };
    const extension = result.entries?.[0]?.extXdr;
    const entry = extension ? xdr.LedgerEntryExt.fromXDR(extension, "base64") : undefined;
    const sponsor = entry?.type === "v1" ? entry.value.sponsoringId : null;
    return sponsor?.toXDR("base64") === key.xdrPublicKey().toXDR("base64");
  }

  async function pay(transactionXdr: string) {
    const tx = TransactionBuilder.fromXDR(transactionXdr, network.passphrase);
    if (!(tx instanceof Transaction) || tx.operations.length !== 1) deny("bad-input");
    const [op] = tx.operations;
    const call =
      op?.type === "invokeHostFunction" && op.func.type === "hostFunctionTypeInvokeContract"
        ? op.func.invokeContract
        : null;
    const contract = call && Address.fromScAddress(call.contractAddress).toString();
    const method = call?.functionName.toString() ?? "";
    const ours =
      (contract === marketId && CALLS.includes(method)) || (contract === accountsId && method === "open");
    // A call on entries that were archived has to bring them back first.
    if (!ours && op?.type !== "restoreFootprint") deny("bad-input");
    // Before anything is counted: nobody uses up the calls of somebody else's account.
    const who = Keypair.fromPublicKey(tx.source);
    if (!tx.signatures.some((s) => who.verify(tx.hash(), s.signature))) deny("wrong-signer");
    if (!(await holds(tx.source))) deny("yourself");

    const bump = TransactionBuilder.buildFeeBumpTransaction(key, BASE_FEE, tx, network.passphrase);
    today();
    const sum = (paidFor.get(tx.source) ?? 0n) + BigInt(bump.fee);
    if (sum > MOST) deny("no-fees");
    charge(BigInt(bump.fee));
    paidFor.set(tx.source, sum);
    bump.sign(key);
    const sent = await ask(chain.server.sendTransaction(bump));
    if (sent.status === "PENDING" || sent.status === "DUPLICATE") return;
    const result = sent.errorResult?.result;
    const inner = result?.type === "txFeeBumpInnerFailed" ? result.value.result.result.type : undefined;
    if (sent.status === "TRY_AGAIN_LATER" || inner === "txBadSeq") deny("busy");
    deny(result?.type === "txInsufficientBalance" ? "no-fees" : "unknown");
  }

  // shortcut: one note at a time, as all take this key's next sequence number; add channel accounts when
  // people wait for each other.
  let turn: Promise<unknown> = Promise.resolve();
  function inTurn(task: () => Promise<void>) {
    const done = turn.then(task);
    turn = done.catch(() => {});
    return done;
  }

  /** Answers a request. Never rejects. */
  return async (path: string, body: string): Promise<{ address?: string; refusal?: Refusal }> => {
    try {
      if (path === "/spend") await inTurn(() => spend(JSON.parse(body)));
      else if (path === "/pay") await pay(body);
      else return { address: own };
      return {};
    } catch (error) {
      return { refusal: error instanceof Denied ? error.refusal : "bad-input" };
    }
  };
}
