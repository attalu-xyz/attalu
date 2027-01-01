/** What the relayer refuses, without a network. A whole private bet is in `web/src/vault/relayer.chain.test.ts`. */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  Account,
  Address,
  BASE_FEE,
  Contract,
  Keypair,
  Operation,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { relayer } from "./relayer.ts";

const LOCAL = "Standalone Network ; February 2017";
const MARKET = "CC6PSDGEJIM23JQGZKCMTPPWFUQGRYILRBUENC2SXGXTGXDILWPX5CT6";
const ACCOUNTS = "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM";
const key = Keypair.random();
const who = Keypair.random();

const builder = () =>
  new TransactionBuilder(new Account(who.publicKey(), "1"), { fee: BASE_FEE, networkPassphrase: LOCAL });
const call = (method: string, contract = MARKET, signer: Keypair | null = who) => {
  const tx = builder().addOperation(new Contract(contract).call(method)).setTimeout(60).build();
  if (signer) tx.sign(signer);
  return tx.toXDR();
};
const answer = relayer({
  key,
  rpcUrl: "http://127.0.0.1:1",
  passphrase: LOCAL,
  vaultId: MARKET,
  marketId: MARKET,
  accountsId: ACCOUNTS,
  daily: 10_000_000n,
});

test("says which account it is", async () => {
  assert.deepEqual(await answer("/", ""), { address: key.publicKey() });
});

test("pays only for what a hidden account does in the market, signed by it", async () => {
  const other = new Address(Keypair.random().publicKey()).toString();
  const payment = builder()
    .addOperation(Operation.createAccount({ destination: other, startingBalance: "1" }))
    .setTimeout(60)
    .build();
  payment.sign(who);
  const elsewhere = "CC2TFJQ2BPRVDLNZLUR2O7SYUKPKGKBAONMC3FZIOV54W27VIOMGPOQ3";
  for (const bad of [
    "",
    "nonsense",
    call("open"),
    call("resolve"),
    call("bid", elsewhere),
    call("open", elsewhere),
    call("bid", ACCOUNTS),
    payment.toXDR(),
  ]) {
    assert.deepEqual(await answer("/pay", bad), { refusal: "bad-input" });
  }
  for (const good of [call("bid"), call("open", ACCOUNTS)]) {
    assert.deepEqual(await answer("/pay", good), { refusal: "offline" });
  }
  for (const signer of [null, Keypair.random()]) {
    assert.deepEqual(await answer("/pay", call("bid", MARKET, signer)), { refusal: "wrong-signer" });
  }
});

test("spends only a request that is well formed", async () => {
  const request = { to: MARKET, payer: who.publicKey(), publics: "00", proof: "00" };
  for (const bad of [
    "",
    "{}",
    JSON.stringify({ ...request, payer: key.publicKey() }),
    JSON.stringify({ ...request, to: "nobody" }),
    JSON.stringify({ ...request, proof: "0" }),
    JSON.stringify({ ...request, publics: "zz" }),
  ]) {
    assert.deepEqual(await answer("/spend", bad), { refusal: "bad-input" });
  }
  assert.deepEqual(await answer("/spend", JSON.stringify(request)), { refusal: "offline" });
});
