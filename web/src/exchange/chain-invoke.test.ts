// @vitest-environment node
/** What `chainClient` sends and how it reads the answers, against a pretend RPC node. */
import { Keypair, SorobanDataBuilder, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chainClient } from "./chain-invoke";
import type { Signer } from "./exchange";

const passphrase = "Test";
const CONTRACT = "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM";
const key = Keypair.random();
const who: Signer = {
  address: key.publicKey(),
  sign: async (transactionXdr) => {
    const tx = TransactionBuilder.fromXDR(transactionXdr, passphrase);
    tx.sign(key);
    return tx.toXDR();
  },
};

/** Each answer of `getTransaction` in turn: a status, or `null` for a request that never got one. */
let answers: (string | null)[];
/** Whether the signer's account exists; null when the node cannot be reached. */
let funded: boolean | null;
let sent: number;
let chain: ReturnType<typeof chainClient>;

function pretend(data = new SorobanDataBuilder().setResourceFee(100_000)) {
  const server = chain.server as unknown as Record<string, unknown>;
  server.getLedgerEntries = async () => {
    if (funded === null) throw new TypeError("fetch failed");
    return { latestLedger: 1, entries: funded ? [{ val: { type: "account", value: { seqNum: 1n } } }] : [] };
  };
  server.simulateTransaction = async () => ({
    _parsed: true,
    id: "1",
    latestLedger: 1,
    events: [],
    minResourceFee: String(data.build().resourceFee),
    transactionData: data,
    result: { auth: [], retval: xdr.ScVal.scvU32(7) },
  });
  server.sendTransaction = async () => {
    sent++;
    return { status: "PENDING", hash: "00" };
  };
  server.getTransaction = async () => {
    const status = answers.length ? answers.shift() : "NOT_FOUND";
    if (status === null) throw new TypeError("fetch failed");
    const closed = Math.floor(Date.now() / 1000);
    return status === "SUCCESS"
      ? { status, latestLedgerCloseTime: closed, returnValue: xdr.ScVal.scvU32(7) }
      : { status, latestLedgerCloseTime: closed };
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  [answers, sent, funded] = [[], 0, true];
  chain = chainClient({ rpcUrl: "https://rpc.invalid", passphrase });
  pretend();
});
afterEach(() => {
  vi.useRealTimers();
});

const invoke = () => chain.invoke(who, CONTRACT, "bid", []);
/** Runs the clock on until the call settles. */
async function settle<T>(call: Promise<T>): Promise<PromiseSettledResult<T>> {
  const done = Promise.allSettled([call]);
  await vi.runAllTimersAsync();
  return (await done)[0] as PromiseSettledResult<T>;
}

describe("chain client", () => {
  it("keeps asking through lost answers until the transaction is in", async () => {
    answers = [null, "NOT_FOUND", null, null, "SUCCESS"];
    expect(await settle(invoke())).toEqual({ status: "fulfilled", value: 7 });
    expect(sent).toBe(1);
  });

  it("asks for as long as the transaction could still land", async () => {
    // Three minutes of nothing, then it is in.
    answers = [...Array(180).fill("NOT_FOUND"), "SUCCESS"];
    expect(await settle(invoke())).toEqual({ status: "fulfilled", value: 7 });
  });

  it("says the outcome is unknown when the network never answers", async () => {
    answers = Array(1000).fill(null);
    const result = await settle(invoke());
    expect(result).toMatchObject({ status: "rejected", reason: { refusal: "unconfirmed" } });
    expect(sent).toBe(1);
  });

  it("says nothing happened once no ledger can take the transaction any more", async () => {
    const result = await settle(invoke());
    expect(result).toMatchObject({ status: "rejected", reason: { refusal: "unknown" } });
  });

  it("tells an account that does not exist from a network that cannot be reached", async () => {
    funded = false;
    await expect(invoke()).rejects.toMatchObject({ refusal: "not-enough-money" });
    funded = null;
    await expect(invoke()).rejects.toMatchObject({ refusal: "offline" });
  });
});
