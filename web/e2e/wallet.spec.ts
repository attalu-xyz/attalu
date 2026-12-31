/**
 * A new person with an empty wallet, on the local network of `scripts/local.sh`. The extension is a
 * stand-in that answers like xBull's and signs for real; the app cannot tell the difference.
 */
import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";

const file = new URL("../.env.local", import.meta.url);
const env = existsSync(file) ? readFileSync(file, "utf8") : "";
const LOCAL = "Standalone Network ; February 2017";

test("connects, gets test dollars, places and cancels an order, and is still there after a reload", async ({
  page,
}) => {
  test.skip(!env.includes("VITE_FAUCET_ID=C") || !env.includes(LOCAL), "no local network");
  test.setTimeout(90_000);
  const key = Keypair.random();
  const short = `${key.publicKey().slice(0, 4)}…${key.publicKey().slice(-4)}`;
  let declines = false;
  await page.exposeFunction("signInTest", (xdr: string) => {
    if (declines) return { error: { code: -4, message: "The user rejected this request." } };
    const transaction = TransactionBuilder.fromXDR(xdr, LOCAL);
    transaction.sign(key);
    return { signedTxXdr: transaction.toXDR() };
  });
  await page.addInitScript((address) => {
    const { signInTest } = window as unknown as { signInTest: (xdr: string) => Promise<never> };
    window.xBullSDK = {
      getAddress: async () => ({ address }),
      signTransaction: ({ xdr }) => signInTest(xdr),
    };
  }, key.publicKey());

  await page.goto("/vault");
  await page.getByRole("button", { name: "Connect wallet" }).click();
  await page.getByRole("button", { name: "Varial" }).click();
  await expect(page.getByText("Varial is not installed")).toBeVisible();
  await page.getByRole("button", { name: "xBull" }).click();
  await expect(page.getByRole("button", { name: short })).toBeVisible();

  await page.getByRole("button", { name: "Get $1,000 of test dollars" }).click();
  await expect(page.getByText("$1,000 of test dollars is in your wallet.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("leaving $970.00")).toBeVisible();

  await page.goto("/m/3");
  await expect(page.getByRole("button", { name: short })).toBeVisible();
  // At a price of their own, so that it does not matter who is selling.
  const offer = page.getByRole("button", { name: "Offer to buy 500 YES at 2¢" });
  await page.getByRole("button", { name: "Set my price" }).click();
  await page.getByRole("textbox", { name: "My price" }).fill("2");
  declines = true;
  await offer.click();
  await expect(page.getByText("The signature was declined").first()).toBeVisible({ timeout: 15_000 });
  declines = false;
  await page.reload();
  await offer.click();
  await page.getByRole("button", { name: /^Cancel, \$/ }).click({ timeout: 30_000 });
  await expect(page.getByText("Order cancelled")).toBeVisible({ timeout: 30_000 });
});
