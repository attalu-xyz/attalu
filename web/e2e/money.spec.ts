import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, test } from "@playwright/test";

const SHOTS = "/tmp/claude-1002/s/429432923469/scratchpad/shots";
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

/** Reads the words on screen and picks the asked ones. */
async function savePhrase(page: Page, press: (target: Locator) => Promise<void>) {
  await press(page.getByRole("button", { name: "Show recovery phrase" }));
  const list = page.getByRole("list", { name: "Your recovery phrase" }).locator("li");
  await expect(list).toHaveCount(16);
  const words = await list.allInnerTexts();
  await press(page.getByRole("button", { name: "I wrote it down" }));
  const groups = page.getByRole("group", { name: /^Word / });
  await expect(groups).toHaveCount(3);
  for (const group of await groups.all()) {
    const n = Number((await group.locator("legend").innerText()).replace("Word ", ""));
    const radio = group.getByRole("radio", { name: words[n - 1], exact: true });
    await radio.focus();
    await page.keyboard.press("Space");
  }
  await press(page.getByRole("button", { name: "Confirm the words" }));
  await expect(page.getByText("Saved. These words")).toBeVisible();
  return words;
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

    test("vault: save the phrase, deposit after a failure, restore with a warning", async ({ page }) => {
      await page.goto("/vault?demo&fail=deposit");
      const deposit = page.getByRole("button", { name: "Deposit $30" });
      await expect(deposit).toBeDisabled();
      await both(page, "vault", "start");

      await page.getByRole("button", { name: "Show recovery phrase" }).click();
      await shot(page, "vault/phrase");
      await clean(page, "phrase");
      await page.getByRole("button", { name: "I wrote it down" }).click();
      await page.getByRole("button", { name: "Confirm the words" }).click();
      await expect(page.getByRole("alert")).toContainText("That is not word");
      await clean(page, "quiz");
      await shot(page, "vault/quiz");
      await page.getByRole("button", { name: "Show the phrase again" }).click();
      await page.getByRole("button", { name: "Hide the words" }).click();
      const words = await savePhrase(page, (target) => target.click());
      // Nothing about the phrase reaches the address or the title.
      expect(`${page.url()} ${await page.title()}`).not.toContain(words.slice(0, 3).join(" "));

      await deposit.click();
      await expect(page.getByText("Waiting for the network")).toBeVisible();
      await expect(page.getByText("Could not reach the network")).toBeVisible();
      await shot(page, "vault/failed");
      await page.getByRole("button", { name: "Try again" }).click();
      await expect(page.getByText("3 notes left, $30.00")).toBeVisible();

      await page.getByText("Use a recovery phrase you already have").click();
      const box = page.getByRole("textbox", { name: "Recovery phrase" });
      await box.fill("not a phrase");
      await page.getByRole("button", { name: "Restore from this phrase" }).click();
      const sheet = page.getByRole("dialog", { name: "Replace your phrase?" });
      await expect(sheet).toContainText("3 notes ($30.00)");
      await shot(page, "vault/replace");
      await sheet.getByRole("button", { name: "Replace the phrase" }).click();
      await expect(page.getByText("Those words are not a recovery phrase")).toBeVisible();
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
  await savePhrase(page, (target) => target.click());
  await page.getByRole("button", { name: "Deposit $30" }).click();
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

test("keyboard alone: save the phrase and deposit, then claim", async ({ page }) => {
  await page.goto("/vault?demo");
  const press = async (target: Locator) => {
    await target.focus();
    await page.keyboard.press("Enter");
  };
  await savePhrase(page, press);
  await expect(page.getByRole("heading", { name: "Recovery phrase" })).toBeFocused();
  await page.getByRole("textbox", { name: "Amount" }).focus();
  await page.keyboard.press("ArrowUp");
  await press(page.getByRole("button", { name: "Deposit $40" }));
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
  await page.getByRole("button", { name: "Show recovery phrase" }).click();
  await fits("phrase");
  await page.getByRole("button", { name: "I wrote it down" }).click();
  await fits("quiz");
});
