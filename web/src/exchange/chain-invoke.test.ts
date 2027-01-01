// @vitest-environment node
/** What `chainClient` sends and how it reads the answers, against a pretend RPC node. */
import { bytesToHex } from "@noble/hashes/utils.js";
import {
  Address,
  Keypair,
  SorobanDataBuilder,
  scValToNative,
  type Transaction,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";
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
/** Each answer of `sendTransaction` in turn, then PENDING; null for one that got lost. */
let sends: (object | null)[];
/** What has to be authorized, as the simulation says. */
let needed: xdr.SorobanAuthorizationEntry[];
/** The newest ledger. */
let ledger: number;
/** Whether the signer's account exists; null when the node cannot be reached. */
let funded: boolean | null;
let sent: number;
/** Of the different transactions among them. */
let hashes: Set<string>;
/** The last transaction sent. */
let last: Transaction;
let chain: ReturnType<typeof chainClient>;

function pretend(data = new SorobanDataBuilder().setResourceFee(100_000), stateChanges?: unknown[]) {
  const server = chain.server as unknown as Record<string, unknown>;
  server.getLedgerEntries = async () => {
    if (funded === null) throw new TypeError("fetch failed");
    return { latestLedger: 1, entries: funded ? [{ val: { type: "account", value: { seqNum: 1n } } }] : [] };
  };
  server.getLatestLedger = async () => ({ sequence: ledger });
  server.simulateTransaction = async () => ({
    _parsed: true,
    id: "1",
    latestLedger: ledger,
    events: [],
    minResourceFee: String(data.build().resourceFee),
    transactionData: data,
    result: { auth: needed, retval: xdr.ScVal.scvU32(7) },
    stateChanges,
  });
  server.sendTransaction = async (tx: Transaction) => {
    last = tx;
    sent++;
    hashes.add(bytesToHex(tx.hash()));
    const answer = sends.length ? sends.shift() : { status: "PENDING" };
    if (!answer) throw new TypeError("fetch failed");
    return answer;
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
  [answers, sends, sent, hashes] = [[], [], 0, new Set()];
  [funded, ledger, needed] = [true, 100, []];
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

  const used = { status: "ERROR", errorResult: { result: { type: "txBadSeq" } } };

  it("sends the same transaction again when the answer to it got lost, never a second one", async () => {
    // It had arrived the first time, so its sequence number is used.
    sends = [null, used];
    answers = ["SUCCESS"];
    expect(await settle(invoke())).toEqual({ status: "fulfilled", value: 7 });
    expect([sent, hashes.size]).toEqual([2, 1]);
  });

  it("does not say to try again when it never hears whether the transaction arrived", async () => {
    sends = [null, { status: "TRY_AGAIN_LATER" }, null, null];
    const result = await settle(invoke());
    expect(result).toMatchObject({ status: "rejected", reason: { refusal: "unconfirmed" } });
    expect([sent, hashes.size]).toEqual([4, 1]);
  });

  it("makes a new transaction when another one used its number first", async () => {
    sends = [used];
    answers = ["SUCCESS"];
    expect(await settle(invoke())).toEqual({ status: "fulfilled", value: 7 });
    expect([sent, hashes.size]).toEqual([2, 2]);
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

  it("says that others were faster when each try lost to somebody else's", async () => {
    answers = ["FAILED", "FAILED", "FAILED"];
    const result = await settle(invoke());
    expect(result).toMatchObject({ status: "rejected", reason: { refusal: "outrun" } });
    expect(sent).toBe(3);
  });

  it("tells an account that does not exist from a network that cannot be reached", async () => {
    funded = false;
    await expect(invoke()).rejects.toMatchObject({ refusal: "not-enough-money" });
    funded = null;
    await expect(invoke()).rejects.toMatchObject({ refusal: "offline" });
  });

  describe("for a contract account", () => {
    const ACCOUNT = "CC2TFJQ2BPRVDLNZLUR2O7SYUKPKGKBAONMC3FZIOV54W27VIOMGPOQ3";
    const open = vi.fn(async () => {});
    const approve = vi.fn((payload: Uint8Array) => payload);
    const account: Signer = { ...who, address: ACCOUNT, contract: { source: who.address, approve, open } };
    const approvals: string[] = [];
    const asks = (address: string, method = "bid", args = [xdr.ScVal.scvU32(1)]) =>
      new xdr.SorobanAuthorizationEntry({
        credentials: xdr.SorobanCredentials.sorobanCredentialsAddressV2(
          new xdr.SorobanAddressCredentials({
            address: new Address(address).toScAddress(),
            nonce: BigInt(Math.floor(Math.random() * 1e9)),
            signatureExpirationLedger: 0,
            signature: xdr.ScVal.scvVoid(),
          }),
        ),
        rootInvocation: new xdr.SorobanAuthorizedInvocation({
          function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
            new xdr.InvokeContractArgs({
              contractAddress: new Address(CONTRACT).toScAddress(),
              functionName: method,
              args,
            }),
          ),
          subInvocations: [],
        }),
      });
    const bid = async (between = () => {}) => {
      approvals.length = 0;
      needed = [asks(ACCOUNT)];
      const server = chain.server as unknown as Record<string, (tx: Transaction) => unknown>;
      const send = server.sendTransaction as (tx: Transaction) => unknown;
      server.sendTransaction = (tx) => {
        const [op] = tx.operations;
        if (op?.type !== "invokeHostFunction") throw new Error("not a call");
        approvals.push(...(op.auth ?? []).map((entry) => entry.toXDR("base64")));
        between();
        return send(tx);
      };
      return settle(chain.invoke(account, CONTRACT, "bid", [xdr.ScVal.scvU32(1)]));
    };

    it("sends from the account that pays, with the approval of the contract for this call", async () => {
      answers = ["SUCCESS"];
      expect(await bid()).toMatchObject({ status: "fulfilled" });
      expect([last.source, last.signatures.length, approvals.length]).toEqual([who.address, 1, 1]);
      const { credentials, rootInvocation } = xdr.SorobanAuthorizationEntry.fromXDR(
        approvals[0] as string,
        "base64",
      );
      if (credentials.type !== "sorobanCredentialsAddressV2") throw new Error(credentials.type);
      const { address, signature, signatureExpirationLedger } = credentials.value;
      expect([Address.fromScAddress(address).toString(), signatureExpirationLedger]).toEqual([ACCOUNT, 130]);
      expect(new Uint8Array(scValToNative(signature))).toEqual(approve.mock.lastCall?.[0]);
      expect(rootInvocation.toXDR("base64")).toBe(asks(ACCOUNT).rootInvocation.toXDR("base64"));
      expect(open).toHaveBeenCalled();
    });

    it("approves only the call it makes, whatever the node asks for", async () => {
      approve.mockClear();
      for (const asked of [
        [asks(ACCOUNT, "withdraw")],
        [asks(ACCOUNT, "bid", [xdr.ScVal.scvU32(2)])],
        [asks(CONTRACT)],
        [asks(ACCOUNT), asks(ACCOUNT)],
      ]) {
        needed = asked;
        expect(await settle(chain.invoke(account, CONTRACT, "bid", [xdr.ScVal.scvU32(1)]))).toMatchObject({
          reason: { refusal: "declined" },
        });
      }
      expect([approve.mock.calls.length, sent]).toEqual([0, 0]);
    });

    it("tries again with the same approval, so that the failed call cannot be sent beside it", async () => {
      answers = ["FAILED", "SUCCESS"];
      await bid();
      expect([approvals.length, new Set(approvals).size]).toEqual([2, 1]);
    });

    it("approves anew once the old approval has run out", async () => {
      answers = ["FAILED", "SUCCESS"];
      await bid(() => {
        ledger += 30;
      });
      expect([approvals.length, new Set(approvals).size]).toEqual([2, 2]);
    });
  });

  describe("a footprint that names the next order", () => {
    const order = (n: number) =>
      xdr.LedgerKey.contractData(
        new xdr.LedgerKeyContractData({
          contract: new Address(CONTRACT).toScAddress(),
          key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Order"), xdr.ScVal.scvU32(n)]),
          durability: xdr.ContractDataDurability.persistent,
        }),
      );
    const simulated = () =>
      new SorobanDataBuilder()
        .setFootprint([], [order(3), order(7)])
        .setResourceFee(100_000)
        .setResources(1e6, 0, 500);
    const data = () => {
      const ext = last.toEnvelope().value.tx.ext;
      if (ext.type !== "sorobanData") throw new Error("no soroban data");
      return ext.value;
    };
    const numbers = () =>
      data().resources.footprint.readWrite.map((k) =>
        k.type === "contractData" ? scValToNative(k.value.key)[1] : 0,
      );

    /** What the simulation reports: `before` null for a key it creates, anything else for one it changes. */
    const changes = (created: number[], changed: number[]) => [
      ...changed.map((n) => ({ type: 2, key: order(n), before: {}, after: {} })),
      ...created.map((n) => ({ type: 1, key: order(n), before: null, after: {} })),
    ];

    it("also names the ten after the order it creates, so that orders elsewhere do not spoil this one", async () => {
      pretend(simulated(), changes([7], [3]));
      answers = ["SUCCESS"];
      await settle(chain.invoke(who, CONTRACT, "bid", [], {}, "Order"));
      expect(numbers()).toEqual([3, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
      // Each added key may be read and written: it is paid for, and the fee covers it.
      const { resourceFee, resources } = data();
      expect([resourceFee, resources.instructions, resources.writeBytes]).toEqual([200_000n, 2e6, 500]);
      expect(Number(last.fee)).toBe(100 + 200_000);
    });

    it("counts from the order it creates, not from a newer one it meets", async () => {
      // A bid filled at once: it meets orders 3 and 7 and creates none. The numbers after 7 may wait in the book.
      pretend(simulated(), changes([], [3, 7]));
      answers = ["SUCCESS"];
      await settle(chain.invoke(who, CONTRACT, "bid", [], {}, "Order"));
      expect([numbers(), data().resourceFee]).toEqual([[3, 7], 100_000n]);
    });

    it("names nothing more when the node does not say what it would create", async () => {
      pretend(simulated());
      answers = ["SUCCESS"];
      await settle(chain.invoke(who, CONTRACT, "bid", [], {}, "Order"));
      expect(numbers()).toEqual([3, 7]);
    });

    it("names nothing more for other calls", async () => {
      pretend(simulated(), changes([7], [3]));
      answers = ["SUCCESS"];
      await settle(chain.invoke(who, CONTRACT, "deposit", []));
      expect([numbers(), data().resourceFee]).toEqual([[3, 7], 100_000n]);
    });
  });
});
