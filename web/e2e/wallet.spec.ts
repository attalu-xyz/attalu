/** A new person with an empty wallet, on the local network of `scripts/local.sh` or, with NETWORK=testnet, the test network. */
import { expect, test } from "@playwright/test";
import { Keypair } from "@stellar/stellar-sdk";
import { network, shortOf, standInWallet } from "./network";

test("connects, gets test dollars, places and cancels an order, and is still there after a reload", async ({
  page,
}) => {
  test.skip(!network.ready, "no deployment");
  test.setTimeout(180_000);
  const key = Keypair.random();
  const short = shortOf(key);
  const wallet = await standInWallet(page, key);

  await page.goto("/vault");
  await page.getByRole("button", { name: "Connect wallet" }).click();
  await page.getByRole("button", { name: "Varial" }).click();
  await expect(page.getByText("Varial is not installed")).toBeVisible();
  await page.getByRole("button", { name: "xBull" }).click();
  await expect(page.getByRole("button", { name: short })).toBeVisible();

  await page.getByRole("button", { name: "Get $1,000 of test dollars" }).click();
  await expect(page.getByText("$1,000 of test dollars is in your wallet.")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("leaving $970.00")).toBeVisible();

  await page.goto("/m/3");
  await expect(page.getByRole("button", { name: short })).toBeVisible();
  // At a price of their own, so that it does not matter who is selling.
  const offer = page.getByRole("button", { name: "Offer to buy 500 YES at 2¢" });
  await page.getByRole("button", { name: "Set my price" }).click();
  await page.getByRole("textbox", { name: "My price" }).fill("2");
  wallet.declines = true;
  await offer.click();
  await expect(page.getByText("The signature was declined").first()).toBeVisible({ timeout: 15_000 });
  wallet.declines = false;
  await page.reload();
  await offer.click();
  await page.getByRole("button", { name: /^Cancel, \$/ }).click({ timeout: 60_000 });
  await expect(page.getByText("Order cancelled")).toBeVisible({ timeout: 60_000 });
});
