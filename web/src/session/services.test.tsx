import { Keypair } from "@stellar/stellar-sdk";
import { renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

/** A fresh module, as the choice is made once per page. */
async function start(address: string) {
  history.replaceState(null, "", address);
  vi.resetModules();
  const { ServicesProvider, useServices } = await import("./services");
  const { result } = renderHook(useServices, { wrapper: ServicesProvider });
  await waitFor(() => expect(result.current).not.toBeNull(), { timeout: 5000 });
  return result.current;
}

it("starts the demo from the address, with the admin and a step that fails", async () => {
  const { demo, exchange, vault, wallet } = await start("/?demo=admin&fail=deposit");
  expect([demo, wallet?.address]).toEqual([true, await exchange.admin()]);
  await expect(vault.deposit(wallet as never, 1)).rejects.toMatchObject({ refusal: "offline" });
});

it("signs with the key from the environment on the local network only", async () => {
  sessionStorage.clear();
  const key = Keypair.random();
  const env = {
    VITE_DEMO: "",
    VITE_RPC_URL: "http://localhost:1/rpc",
    VITE_NETWORK_PASSPHRASE: "Standalone Network ; February 2017",
    VITE_TOKEN_ID: "token",
    VITE_MARKET_ID: "market",
    VITE_VAULT_ID: "vault",
    VITE_ACCOUNTS_ID: "accounts",
    VITE_DEV_WALLET_SECRET: key.secret(),
  };
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  const names = async () => (await start("/")).wallets.map((w) => w.name);
  const local = await start("/");
  expect([local.demo, local.wallet, await names()]).toEqual([
    false,
    null,
    ["Varial", "xBull", "Test person"],
  ]);
  expect(await local.wallets.at(-1)?.connect()).toBe(key.publicKey());

  vi.stubEnv("VITE_NETWORK_PASSPHRASE", "Test SDF Network ; September 2015");
  expect(await names()).toEqual(["Varial", "xBull", "Albedo"]);
});

it("waits after friendbot until the node has the account", async () => {
  vi.stubGlobal("fetch", async () => new Response("{}"));
  const { friendbot } = await import("./services");
  const find = vi.fn().mockRejectedValueOnce(new Error("Account not found: G")).mockResolvedValue({});
  await friendbot("http://friendbot.example", find)("G");
  expect(find.mock.calls).toEqual([["G"], ["G"]]);
  vi.unstubAllGlobals();
});
