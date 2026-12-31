import type { Page } from "@playwright/test";

/** Makes the first deposit and keeps the vault key as words, which it returns. */
export async function firstDeposit(page: Page, dollars: number): Promise<string[]> {
  await page.getByRole("button", { name: `Deposit $${dollars}`, exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Keep a copy of your vault key" });
  await sheet.getByRole("button", { name: "Write it down as words instead" }).click();
  const list = sheet.getByRole("list", { name: "Your vault key" }).locator("li");
  await list.first().waitFor();
  const words = await list.allInnerTexts();
  await sheet.getByRole("button", { name: `I wrote them down, deposit $${dollars}` }).click();
  return words;
}
