/**
 * A private bet paid by a running relayer: `scripts/local.sh relayer`, then with its address in
 * VITE_RELAYER_URL `npx playwright test relayer`. With `scripts/testnet.sh relayer` and NETWORK=testnet on
 * the test network. `private-bet.spec.ts` plays the rest, without one.
 */
import { expect, test } from "@playwright/test";
import { Address, Keypair, rpc } from "@stellar/stellar-sdk";
import { chainExchange } from "../src/exchange/chain";
import { chainClient } from "../src/exchange/chain-invoke";
import { accountOf } from "../src/vault/account";
import { keySigner } from "../src/vault/chain";
import { keysOf } from "../src/vault/recovery";
import { network, standInWallet } from "./network";
import { firstDeposit, showBalance } from "./vault-key";

const { passphrase, rpcUrl, friendbot, vaultId, accountsId, marketId, oracleId, tokenId, faucetId } = network;

test.use({ viewport: { width: 1280, height: 900 }, contextOptions: { reducedMotion: "reduce" } });

test("a private bet whose accounts never have XLM", async ({ page }) => {
  test.skip(!network.ready || !process.env.VITE_RELAYER_URL, "no relayer");
  test.setTimeout(400_000);
  const server = new rpc.Server(rpcUrl, { allowHttp: true });
  const exchange = chainExchange({ rpcUrl, passphrase, marketId, oracleId, tokenId });
  const wallet = Keypair.random();
  const person = keySigner(wallet, passphrase);
  await server.fundAddress(person.address, friendbot);
  await chainClient({ rpcUrl, passphrase }).invoke(person, faucetId, "drip", [
    new Address(person.address).toScVal(),
  ]);
  const market = await exchange.open(person, {
    question: "Does the relayer pay for a bet?",
    rules: "YES if this test passes. Every other case is NO.",
    source: "e2e/relayer.spec.ts",
    closesAt: Math.floor(Date.now() / 1000) + 900,
  });
  await exchange.place(person, market, { action: "buy", side: "no", price: 40, qty: 20 });

  const friendbotAsked: string[] = [];
  page.on("request", (r) => r.url().startsWith(friendbot) && friendbotAsked.push(r.url()));
  await standInWallet(page, wallet);
  await page.goto("/vault");
  await page.getByRole("button", { name: "Connect wallet" }).click();
  await page.getByRole("button", { name: "xBull" }).click();
  const amount = page.getByRole("textbox", { name: "Amount" });
  await showBalance(page, amount);
  await amount.fill("20");
  await amount.blur();
  const words = await firstDeposit(page, 20);
  await expect(page.getByText("2 notes left, $20.00")).toBeVisible({ timeout: 120_000 });

  await page.getByRole("switch", { name: "Private" }).click();
  await page.goto(`/m/${market}`);
  const ticket = page.locator("#ticket");
  await ticket.getByRole("textbox", { name: "Amount" }).fill("5");
  await ticket.getByRole("textbox", { name: "Amount" }).blur();
  await ticket.getByRole("button", { name: /^Move \$10\.00 and buy 8 YES/ }).click();
  // Requests to a public network get lost, and then the app offers to go on from there.
  await expect(async () => {
    const again = ticket.getByRole("button", { name: "Try again" });
    if (await again.isVisible()) await again.click();
    await expect(page.getByText("Bought 8 YES")).toBeVisible({ timeout: 10_000 });
  }).toPass({ timeout: 180_000 });

  const keys = keysOf(words.join(" "), passphrase, vaultId);
  const hidden = accountOf(keys.accountSeed(market), passphrase, accountsId).address;
  const payer = Keypair.fromRawEd25519Seed(keys.feeSeed(market) as Buffer).publicKey();
  expect((await exchange.account(hidden, market)).positions).toEqual([{ marketId: market, yes: 8, no: 0 }]);
  expect((await server.getAccountEntry(payer)).balance.toString()).toBe("0");
  expect(friendbotAsked).toEqual([]);
});
