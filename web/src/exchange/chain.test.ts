// @vitest-environment node
/** The shared tests on a network on this machine: `scripts/local.sh up`, then `scripts/local.sh test`. */
import { readFileSync } from "node:fs";
import { Asset, BASE_FEE, Keypair, Operation, rpc, TransactionBuilder } from "@stellar/stellar-sdk";
import { expect, it, vi } from "vitest";
import { chainExchange } from "./chain";
import { describeExchange } from "./contract.test";
import type { Signer } from "./exchange";

const LOCAL = "Standalone Network ; February 2017";

// Importing the shared tests also registers their memory run, which `npx vitest` covers already.
if (!process.env.CHAIN_TEST) {
  it.skip("runs against a local network with CHAIN_TEST=1", () => {});
} else {
  vi.setConfig({ testTimeout: 900_000, hookTimeout: 120_000 });
  const env = Object.fromEntries(
    readFileSync(".env.local", "utf8")
      .trim()
      .split("\n")
      .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
  );
  const rpcUrl = env.VITE_RPC_URL as string;
  const passphrase = env.VITE_NETWORK_PASSPHRASE as string;
  if (passphrase !== LOCAL) throw new Error("only the local network");
  const server = new rpc.Server(rpcUrl, { allowHttp: true });
  const admins = (process.env.CHAIN_ADMIN_SECRETS as string).split(" ").map((s) => Keypair.fromSecret(s));
  const issuer = Keypair.fromSecret(process.env.CHAIN_ISSUER_SECRET as string);

  const signer = (key: Keypair): Signer => ({
    address: key.publicKey(),
    sign: async (xdr) => {
      const tx = TransactionBuilder.fromXDR(xdr, passphrase);
      tx.sign(key);
      return tx.toXDR();
    },
  });

  /** Funded by the node's own friendbot, then given $1000. */
  async function person() {
    const key = Keypair.random();
    await server.fundAddress(key.publicKey(), new URL("/friendbot", rpcUrl).href);
    const dollar = new Asset("USDC", issuer.publicKey());
    // The person is the source, so that the issuer's sequence number is never contended.
    const tx = new TransactionBuilder(await server.getAccount(key.publicKey()), {
      fee: BASE_FEE,
      networkPassphrase: passphrase,
    })
      .addOperation(Operation.changeTrust({ asset: dollar }))
      .addOperation(
        Operation.payment({
          source: issuer.publicKey(),
          destination: key.publicKey(),
          asset: dollar,
          amount: "1000",
        }),
      )
      .setTimeout(60)
      .build();
    tx.sign(key, issuer);
    const sent = await server.sendTransaction(tx);
    const done = await server.pollTransaction(sent.hash, { attempts: 60, sleepStrategy: () => 500 });
    if (done.status !== "SUCCESS") throw new Error(`could not fund a person: ${done.status}`);
    return signer(key);
  }

  const exchange = () =>
    chainExchange({
      rpcUrl,
      passphrase,
      marketId: env.VITE_MARKET_ID as string,
      oracleId: env.VITE_ORACLE_ID as string,
      tokenId: env.VITE_TOKEN_ID as string,
    });

  // Both are simulated against the same next order number, so one of them has to try again.
  it("places two orders sent at the same moment", async () => {
    const x = exchange();
    const [a, b] = [await person(), await person()];
    const closesAt = Math.floor(Date.now() / 1000) + 3600;
    const market = { question: "Will it rain?", rules: "r".repeat(20), source: "a.example", closesAt };
    const id = await x.open(a, market);
    const order = { action: "buy", side: "yes", price: 30, qty: 1 } as const;
    const [first, second] = await Promise.all([x.place(a, id, order), x.place(b, id, order)]);
    expect(first.order).not.toBe(second.order);
    expect((await x.book(id, "yes")).bids).toEqual([{ price: 30, qty: 2 }]);
  });

  // Each tab picks the next sequence number of the wallet by itself, so one has to wait for the other.
  it("places an order from each of two tabs of one person", async () => {
    const [x, tab] = [exchange(), exchange()];
    const a = await person();
    const closesAt = Math.floor(Date.now() / 1000) + 3600;
    const id = await x.open(a, {
      question: "Will it rain?",
      rules: "r".repeat(20),
      source: "a.example",
      closesAt,
    });
    const at = (price: number) => ({ action: "buy", side: "yes", price, qty: 1 }) as const;
    await Promise.all([x.place(a, id, at(30)), tab.place(a, id, at(31))]);
    expect((await x.book(id, "yes")).bids).toEqual(
      [at(31), at(30)].map(({ price, qty }) => ({ price, qty })),
    );
  });

  describeExchange("chain exchange", async () => {
    const test = expect.getState().currentTestName ?? "";
    // Ledger time cannot be moved, so the tests' clock runs behind and "in an hour" is soon.
    const soon = /random operations/.test(test)
      ? 240
      : /closing time|resolved once|pays winners|three admins|price market/.test(test)
        ? 45
        : 3600;
    const now = () => Math.floor(Date.now() / 1000) - 3600 + soon;
    return {
      exchange: exchange(),
      admins: admins.map(signer),
      person,
      now,
      // A few ledgers past it, so that the ledger's clock is past it too.
      until: async (at) => {
        // In short steps: the machine's clock may be set back while we wait.
        while (Date.now() / 1000 < at + 6) await new Promise((done) => setTimeout(done, 1000));
      },
    };
  });
}
