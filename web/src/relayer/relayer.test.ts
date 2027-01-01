// @vitest-environment node
/** The relayer: what it refuses, and with CHAIN_TEST=1 a private bet paid by it (`scripts/local.sh test`). */
import { readFileSync } from "node:fs";
import {
  Account,
  Address,
  BASE_FEE,
  Contract,
  Keypair,
  Operation,
  rpc,
  SorobanDataBuilder,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { chainExchange } from "../exchange/chain";
import { chainClient } from "../exchange/chain-invoke";
import { DOLLAR } from "../exchange/exchange";
import { chainVault, keySigner } from "../vault/chain";
import type { Prover } from "../vault/prover/client";
import init, * as wasm from "../vault/prover/pkg/prover";
import { keysOf, phraseRecovery } from "../vault/recovery";
import { relayerClient } from "../vault/relayer";
import { NOTE } from "../vault/vault";
import { relayer } from "./relayer";

type Setting =
  `VITE_${"RPC_URL" | "NETWORK_PASSPHRASE" | "FRIENDBOT_URL" | "FAUCET_ID" | "VAULT_ID" | "ACCOUNTS_ID" | "MARKET_ID" | "TOKEN_ID"}`;

const LOCAL = "Standalone Network ; February 2017";
const MARKET = "CC6PSDGEJIM23JQGZKCMTPPWFUQGRYILRBUENC2SXGXTGXDILWPX5CT6";
const ACCOUNTS = "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM";
const key = Keypair.random();
const who = Keypair.random();
const XLM = 10_000_000n;

const call = (method: string, contract = MARKET, signer: Keypair | null = who) => {
  const tx = new TransactionBuilder(new Account(who.publicKey(), "1"), {
    fee: BASE_FEE,
    networkPassphrase: LOCAL,
  })
    .addOperation(new Contract(contract).call(method))
    .setTimeout(60)
    .build();
  if (signer) tx.sign(signer);
  return tx.toXDR();
};

describe("relayer without a network", () => {
  const answer = relayer({
    key,
    rpcUrl: "http://127.0.0.1:1",
    passphrase: LOCAL,
    vaultId: MARKET,
    marketId: MARKET,
    accountsId: ACCOUNTS,
    daily: XLM,
  });

  it("says which account it is", async () => {
    expect(await answer("/", "")).toEqual({ address: key.publicKey() });
  });

  it("pays only for what a hidden account does in the market, signed by it", async () => {
    const other = new Address(Keypair.random().publicKey());
    const payment = new TransactionBuilder(new Account(who.publicKey(), "1"), {
      fee: BASE_FEE,
      networkPassphrase: LOCAL,
    })
      .addOperation(Operation.createAccount({ destination: other.toString(), startingBalance: "1" }))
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
      expect(await answer("/pay", bad)).toEqual({ refusal: "bad-input" });
    }
    for (const good of [call("bid"), call("open", ACCOUNTS)]) {
      expect(await answer("/pay", good)).toEqual({ refusal: "offline" });
    }
    for (const signer of [null, Keypair.random()]) {
      expect(await answer("/pay", call("bid", MARKET, signer))).toEqual({ refusal: "wrong-signer" });
    }
    for (const bad of [
      "",
      "{}",
      JSON.stringify({ to: MARKET, payer: key.publicKey(), publics: "", proof: "" }),
    ]) {
      expect(await answer("/spend", bad)).toEqual({ refusal: "bad-input" });
    }
  });
});

describe.skipIf(!process.env.CHAIN_TEST)("relayer on the local network", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("pays for a private bet of an account that never has XLM", { timeout: 300_000 }, async () => {
    const env: { [name in Setting]: string } = Object.fromEntries(
      readFileSync(".env.local", "utf8")
        .trim()
        .split("\n")
        .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
    ) as never;
    const { VITE_RPC_URL: rpcUrl, VITE_NETWORK_PASSPHRASE: passphrase, VITE_FRIENDBOT_URL: friendbot } = env;
    const { VITE_VAULT_ID: vaultId, VITE_MARKET_ID: marketId, VITE_TOKEN_ID: tokenId } = env;
    const accountsId = env.VITE_ACCOUNTS_ID;
    if (passphrase !== LOCAL) throw new Error("only the local network");
    await init({ module_or_path: readFileSync("src/vault/prover/pkg/prover_bg.wasm") });
    const prover: Prover = {
      leaf: async (sk) => wasm.leaf(sk),
      nullifier: async (sk) => wasm.nullifier(sk),
      parent: async (l, r) => wasm.parent(l, r),
      prove: async (sk, index, siblings, ctx) => {
        const out = wasm.prove(sk, index, Uint8Array.from(siblings.flatMap((s) => [...s])), ctx);
        return { publics: out.slice(0, 116), proof: out.slice(116) };
      },
    };
    const server = new rpc.Server(rpcUrl, { allowHttp: true });
    const chain = chainClient({ rpcUrl, passphrase });
    const exchange = chainExchange({ rpcUrl, passphrase, marketId, oracleId: "", tokenId });
    const xlm = async (address: string) => {
      const accountId = Keypair.fromPublicKey(address).xdrPublicKey();
      const entry = await server.getLedgerEntries(
        xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId })),
      );
      const value = entry.entries[0]?.val;
      return value?.type === "account" ? BigInt(value.value.balance) : null;
    };

    const wallet = keySigner(who, passphrase);
    await Promise.all([key, who].map((k) => server.fundAddress(k.publicKey(), friendbot)));
    await chain.invoke(wallet, env.VITE_FAUCET_ID, "drip", [new Address(wallet.address).toScVal()]);

    const options = { key, rpcUrl, passphrase, vaultId, marketId, accountsId };
    let answer = relayer({ ...options, daily: 100n * XLM });
    const web = fetch;
    vi.stubGlobal("fetch", async (url: string | URL | Request, request?: RequestInit) =>
      String(url).startsWith("http://relayer")
        ? Response.json(await answer(new URL(String(url)).pathname, String(request?.body ?? "")))
        : web(url, request),
    );

    const payFees = vi.fn();
    const client = relayerClient("http://relayer/", passphrase, chain.sequenceOf);
    const memory = () => {
      const items = new Map<string, string>();
      return {
        getItem: (k: string) => items.get(k) ?? null,
        setItem: (k: string, v: string) => void items.set(k, v),
      } as Storage;
    };
    const person = (storage = memory()) => {
      const recovery = phraseRecovery(storage, "recovery");
      return chainVault({
        chain,
        passphrase,
        vaultId,
        accountsId,
        prover,
        recovery,
        storage,
        payFees,
        relayer: client,
        balance: async (who, id) => (await exchange.account(who, id)).balance,
      });
    };
    const storage = memory();
    const recovery = phraseRecovery(storage, "recovery");
    const vault = person(storage);
    const id = await exchange.open(wallet, {
      question: "Does the relayer pay?",
      rules: "YES if this test passes, else NO.",
      source: "relayer.test.ts",
      closesAt: Math.floor(Date.now() / 1000) + 3600,
    });
    await vault.deposit(wallet, 3);

    const hidden = await vault.account(id);
    const payer = hidden.contract?.source as string;
    const before = (await xlm(key.publicKey())) as bigint;
    await vault.fund(id, 2, () => {});
    const funded = (await xlm(key.publicKey())) as bigint;
    expect((await exchange.account(hidden.address)).balance).toBe(2n * NOTE);
    expect(await vault.notes()).toBe(1);
    await exchange.place(hidden, id, { action: "buy", side: "yes", price: 50, qty: 10 });
    const bet = (await xlm(key.publicKey())) as bigint;
    const [order] = (await exchange.account(hidden.address, id)).orders;
    await exchange.cancel(hidden, order?.id as number);
    const dollars = (await exchange.account(wallet.address)).wallet;
    expect(await exchange.withdraw(hidden, wallet.address)).toBe(20n * DOLLAR);
    expect((await exchange.account(wallet.address)).wallet).toBe(dollars + 20n * DOLLAR);
    expect([hidden.address[0], await xlm(payer), payFees.mock.calls]).toEqual(["C", 0n, []]);
    const fee = (from: bigint, to: bigint) => `${Number(from - to) / 1e7} XLM`;
    console.log(`two notes and the account ${fee(before, funded)}, the bet ${fee(funded, bet)}`);

    // Not even its own account gets more than its share.
    const seed = keysOf(recovery.phrase(), passphrase, vaultId).feeSeed(id);
    const greedy = new TransactionBuilder(new Account(payer, "1"), {
      fee: BASE_FEE,
      networkPassphrase: passphrase,
    })
      .addOperation(new Contract(marketId).call("bid"))
      .setSorobanData(new SorobanDataBuilder().setResourceFee("30000000").build())
      .setTimeout(60)
      .build();
    greedy.sign(Keypair.fromRawEd25519Seed(seed as Buffer));
    await expect(client.pay(greedy.toXDR())).rejects.toMatchObject({ refusal: "no-fees" });

    // An account that did not come out of the vault pays for itself.
    expect(await client.pay(call("bid", marketId))).toBe("yourself");

    // A proof opens an account only for the one it names, and a spent note opens none.
    const thief = keySigner(Keypair.random(), passphrase);
    const secret = keysOf(recovery.phrase(), passphrase, vaultId).noteSecret(0);
    const publics = Uint8Array.from([
      ...new Uint8Array(36),
      ...(await prover.nullifier(secret)),
      ...new Uint8Array(44),
    ]);
    await expect(client.spend(thief.address, thief, { publics, proof: new Uint8Array(9) })).rejects.toThrow();
    expect(await xlm(thief.address)).toBeNull();

    // Past its day's limit it opens nothing, and the note stays.
    answer = relayer({ ...options, daily: XLM });
    await expect(vault.fund(id + 1, 1, () => {})).rejects.toMatchObject({ refusal: "no-fees" });
    const payerOf = async (v: typeof vault) => (await v.account(id + 1)).contract?.source as string;
    expect([await vault.notes(), await xlm(await payerOf(vault))]).toEqual([1, null]);
    answer = relayer({ ...options, daily: 100n * XLM });

    // Two people at once: both sign for the same place in its queue, and one signs again.
    const other = person();
    await other.deposit(wallet, 1);
    await Promise.all([vault, other].map((v) => v.fund(id + 1, 1, () => {})));
    for (const v of [vault, other]) {
      const { address } = await v.account(id + 1);
      expect([(await exchange.account(address)).balance, await xlm(await payerOf(v))]).toEqual([NOTE, 0n]);
    }
  });
});
