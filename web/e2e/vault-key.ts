import { expect, type Locator, type Page } from "@playwright/test";

/** In private mode the vault reads the wallet's balance only when asked. */
export async function showBalance(page: Page, form: Locator) {
  const ask = page.getByRole("button", { name: "Check my wallet's balance" });
  // The form waits for the wallet's balance, which is a few reads per market: seconds on the test network.
  await expect(ask.or(form)).toBeVisible({ timeout: 30_000 });
  if (await ask.isVisible()) await ask.click();
}

/** Makes the first deposit and keeps the vault key as words, which it returns. */
export async function firstDeposit(page: Page, dollars: number): Promise<string[]> {
  const deposit = page.getByRole("button", { name: `Deposit $${dollars}`, exact: true });
  await showBalance(page, deposit);
  await deposit.click();
  const sheet = page.getByRole("dialog", { name: "Keep a copy of your vault key" });
  await sheet.getByRole("button", { name: "Write it down as words instead" }).click();
  const list = sheet.getByRole("list", { name: "Your vault key" }).locator("li");
  await list.first().waitFor();
  const words = await list.allInnerTexts();
  await sheet.getByRole("button", { name: `I wrote them down, deposit $${dollars}` }).click();
  return words;
}
