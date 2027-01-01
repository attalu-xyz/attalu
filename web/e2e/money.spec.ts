import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { firstDeposit } from "./vault-key";

const SHOTS = "test-results/shots";
const toggle = (page: Page) => page.getByRole("switch", { name: "Private" });
// With reduced motion the browser still cross-fades briefly, and leaves nothing to wait on.
const settled = async (page: Page) => {
  await expect(page.locator(".corona, .veil, html[data-eclipse]")).toHaveCount(0);
  await page.waitForTimeout(500);
};
const nav = (page: Page, name: string) => page.getByRole("link", { name, exact: true }).click();

async function clean(page: Page, label: string) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`),
    label,
  ).toEqual([]);
}
async function shot(page: Page, name: string) {
  const width = page.viewportSize()?.width;
  await page.screenshot({ path: `${SHOTS}/${name}-${width}.png`, fullPage: true });
}
/** Both modes: looked at and checked. */
async function both(page: Page, screen: string, state: string) {
  for (const mode of ["public", "private"]) {
    await clean(page, `${screen} ${state} ${mode}`);
    await shot(page, `${screen}/${state}-${mode}`);
    await toggle(page).click();
    await settled(page);
  }
}

for (const width of [390, 1280]) {
  test.describe(`${width}px`, () => {
    // Still pictures; the shell spec covers the eclipse itself.
    test.use({ viewport: { width, height: 850 }, contextOptions: { reducedMotion: "reduce" } });

    test("portfolio: claim, withdraw, cancel", async ({ page }) => {
      await page.goto("/portfolio?demo");
      await expect(page.getByRole("button", { name: /^Claim \$/ })).toBeVisible();
      await both(page, "portfolio", "start");

      await page.getByRole("button", { name: /^Claim \$/ }).click();
      const withdraw = page.getByRole("button", { name: /^Withdraw \$.* to your wallet/ });
      await expect(withdraw).toBeVisible();
      await expect(page.getByRole("heading", { name: "Waiting for you" })).toBeFocused();
      await withdraw.click();
      await expect(page.getByText("Nothing to claim or withdraw.")).toBeVisible();
      await page.getByRole("button", { name: /^Cancel buy order/ }).click();
      await expect(page.getByRole("button", { name: /^Cancel buy order/ })).toHaveCount(0);
      await expect(page.getByRole("heading", { name: "Tickets and orders" })).toBeFocused();

      await toggle(page).click();
      await settled(page);
      await expect(page.getByText("You hold no tickets")).toBeVisible();
      await shot(page, "portfolio/private-empty");
    });

    test("vault: keep the key, deposit after a failure, open it again from the file", async ({ page }) => {
      await page.goto("/vault?demo&fail=deposit");
      const deposit = page.getByRole("button", { name: "Deposit $30" });
      await expect(deposit).toBeEnabled();
      await both(page, "vault", "start");

      // Closing the sheet deposits nothing.
      await deposit.click();
      const keep = page.getByRole("dialog", { name: "Keep a copy of your vault key" });
      await clean(page, "keep");
      await shot(page, "vault/keep");
      await page.keyboard.press("Escape");
      await expect(keep).toBeHidden();
      await expect(deposit).toBeFocused();
      await expect(page.getByText("0 notes left, $0.00")).toBeVisible();

      await deposit.click();
      const saved = page.waitForEvent("download");
      await keep.getByRole("button", { name: "Download the key" }).click();
      const file = await (await saved).path();
      expect((await saved).suggestedFilename()).toBe("vault-key.txt");
      const key = readFileSync(file, "utf8").trim().split("\n").at(-1) as string;
      expect(key.split(" ")).toHaveLength(12);
      // Nothing about the key reaches the address or the title.
      expect(`${page.url()} ${await page.title()}`).not.toContain(key.split(" ").slice(0, 3).join(" "));

      // A download proves nothing: no deposit until the person says the file is there.
      const have = keep.getByRole("button", { name: "I have the file, deposit $30" });
      await expect(keep.getByText("Check that vault-key.txt is in your downloads.")).toBeFocused();
      await expect(page.getByText("Waiting for the network")).toBeHidden();
      await clean(page, "keep downloaded");
      await shot(page, "vault/keep-downloaded");
      await page.keyboard.press("Escape");
      await expect(keep).toBeHidden();
      await expect(page.getByText("0 notes left, $0.00")).toBeVisible();
      await expect(page.getByRole("button", { name: "Copy the key" })).toHaveCount(0);

      await deposit.click();
      await keep.getByRole("button", { name: "Download the key" }).click();
      const again = page.waitForEvent("download");
      await keep.getByRole("button", { name: "Download it again" }).click();
      expect((await again).suggestedFilename()).toBe("vault-key.txt");
      await have.click();

      await expect(page.getByText("Waiting for the network")).toBeVisible();
      await expect(page.getByText("Could not reach the network")).toBeVisible();
      await shot(page, "vault/failed");
      await page.getByRole("button", { name: "Try again" }).click();
      await expect(page.getByText("3 notes left, $30.00")).toBeVisible();

      // Later copies are the same key and deposit nothing.
      await page.getByRole("button", { name: "Copy the key" }).click();
      await keep.getByRole("button", { name: "Write it down as words instead" }).click();
      await expect(keep.getByRole("listitem")).toHaveText(key.split(" "));
      await keep.getByRole("button", { name: "I wrote them down" }).click();
      await expect(keep).toBeHidden();
      await expect(page.getByText("3 notes left, $30.00")).toBeVisible();

      await page.getByRole("button", { name: "Use another key" }).click();
      const use = page.getByRole("dialog", { name: "Open a vault with its key" });
      await expect(use).toContainText("3 notes ($30.00)");
      await use.getByRole("textbox").fill("not a key");
      await use.getByRole("button", { name: "Replace the key" }).click();
      await expect(use.getByText("That is not a vault key.")).toBeVisible();
      await clean(page, "use");
      await shot(page, "vault/use");
      await use.getByLabel("Choose the key file").setInputFiles(file);
      await expect(use.getByRole("textbox")).toHaveValue(key);
      await use.getByRole("button", { name: "Replace the key" }).click();
      await expect(use).toBeHidden();
      await expect(page.getByText("3 notes left, $30.00")).toBeVisible();
      await both(page, "vault", "after");
    });
  });
}

test("a hidden account is listed by its market and sends its balance where told", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/m/5?demo");
  await toggle(page).click();
  await settled(page);
  const order = page.getByRole("complementary", { name: "Your order" });
  await order.getByRole("link", { name: "Go to your vault" }).click();
  await firstDeposit(page, 30);
  await expect(page.getByText("3 notes left, $30.00")).toBeVisible();
  await page.goBack();
  await order.getByRole("button", { name: /^Move \$10\.00 and buy \d+ YES/ }).click();
  await expect(page.getByText(/^Bought \d+ YES$/)).toBeVisible({ timeout: 15_000 });
  await nav(page, "Portfolio");
  await expect(page.getByText("One hidden account for each market")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Withdraw \$/ })).toBeVisible();
  await shot(page, "portfolio/private-held");
  await clean(page, "private portfolio with a hidden account");

  await page.getByRole("button", { name: /^Withdraw \$/ }).click();
  const sheet = page.getByRole("dialog", { name: "Send to which address?" });
  const box = sheet.getByRole("textbox", { name: "Address" });
  await expect(box).toHaveValue("");
  await box.fill("not an address");
  await sheet.getByRole("button", { name: /^Send \$/ }).click();
  await expect(sheet.getByText("An address is 56")).toBeVisible();
  await box.fill("GDEMOYOU4MZ8P3W7K2N9C5V6B1XQHTJRLFSDA8E3G5Y7U2AAAAAAAYOU");
  await expect(sheet.getByText("Everybody will see that this bet was yours.")).toBeVisible();
  await expect(sheet.getByText("An address is 56")).toBeHidden();
  await clean(page, "send sheet");
  await shot(page, "portfolio/send-wallet-warning");
  await box.fill(`G${"A".repeat(55)}`);
  await expect(sheet.getByText("Everybody will see")).toBeHidden();
  await box.press("Enter");
  await expect(page.getByText(/sent to GAAA…AAAA/)).toBeVisible();
  await expect(page.getByText("Nothing to claim or withdraw.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Waiting for you" })).toBeFocused();
});

test("money comes out of the vault without a bet, also after a failure", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/vault?demo&fail=sending");
  await expect(page.getByRole("heading", { name: "Take money out" })).toBeHidden();
  await firstDeposit(page, 30);
  await expect(page.getByText("3 notes left, $30.00")).toBeVisible();

  await page.getByRole("button", { name: "Take money out" }).click();
  const sheet = page.getByRole("dialog", { name: "Take money out of the vault" });
  const box = sheet.getByRole("textbox", { name: "Address" });
  await expect(box).toHaveValue("");
  await sheet.getByRole("button", { name: "More amount" }).click();
  await box.fill("not an address");
  await sheet.getByRole("button", { name: "Take out $20" }).click();
  await expect(sheet.getByText("An address is 56")).toBeVisible();
  await sheet.getByRole("button", { name: "Use my wallet's address" }).click();
  await expect(sheet.getByText("Everybody will see how much came back to you")).toBeVisible();
  await expect(sheet.getByText("An address is 56")).toBeHidden();
  await clean(page, "take out sheet");
  await shot(page, "vault/take-out");
  await sheet.getByRole("button", { name: "Take out $20" }).click();
  await expect(sheet).toBeHidden();

  await expect(page.getByText("Could not reach the network")).toBeVisible({ timeout: 15_000 });
  await clean(page, "take out failed");
  await shot(page, "vault/take-out-failed");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText(/^\$20\.00 sent to GDEM/)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("1 note left, $10.00")).toBeVisible();
});

test("keyboard alone: keep the key and deposit, then claim", async ({ page }) => {
  await page.goto("/vault?demo");
  const press = async (target: Locator) => {
    await target.focus();
    await page.keyboard.press("Enter");
  };
  await page.getByRole("textbox", { name: "Amount" }).focus();
  await page.keyboard.press("ArrowUp");
  await press(page.getByRole("button", { name: "Deposit $40" }));
  await press(page.getByRole("button", { name: "Write it down as words instead" }));
  await press(page.getByRole("button", { name: "I wrote them down, deposit $40" }));
  await expect(page.getByText("4 notes left, $40.00")).toBeVisible();

  await press(page.getByRole("link", { name: "Portfolio", exact: true }));
  await press(page.getByRole("button", { name: /^Claim \$/ }));
  await expect(page.getByRole("heading", { name: "Waiting for you" })).toBeFocused();
});

test("no sideways scroll at 360px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const fits = async (label: string) =>
    expect(await page.evaluate(() => document.documentElement.scrollWidth), label).toBeLessThanOrEqual(360);
  await page.goto("/portfolio?demo");
  await expect(page.getByRole("button", { name: /^Claim \$/ })).toBeVisible();
  await fits("portfolio");
  await page.goto("/vault?demo");
  await page.getByRole("button", { name: "Deposit $30" }).click();
  await page.getByRole("button", { name: "Write it down as words instead" }).click();
  await expect(page.getByRole("list", { name: "Your vault key" })).toBeVisible();
  await fits("key");
});
