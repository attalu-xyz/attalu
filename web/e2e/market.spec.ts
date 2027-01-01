import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { firstDeposit } from "./vault-key";

test.describe.configure({ mode: "parallel" });

/** The demo's markets, by what state they are in. */
const OPEN = "/m/5";
const CLOSED = "/m/4";
const RESOLVED = "/m/2";

const toggle = (page: Page) => page.getByRole("switch", { name: "Private" });
const ready = (page: Page) => expect(page.getByRole("heading", { name: "Yours" })).toBeVisible();
/** Waits for the eclipse to have both started and ended, so nothing is checked half way. */
const flip = async (page: Page) => {
  const next = (await page.locator("html").getAttribute("data-mode")) === "private" ? "public" : "private";
  await toggle(page).click();
  await expect(page.locator("html")).toHaveAttribute("data-mode", next);
  await expect(page.locator(".corona, .veil, html[data-eclipse]")).toHaveCount(0);
};
async function problems(page: Page) {
  return (await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`);
}
const shot = async (page: Page, name: string, fullPage = true) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage });
};

/** Makes a first deposit through the vault screen, without reloading the demo. */
async function fillVault(page: Page) {
  await page.getByRole("link", { name: "Vault", exact: true }).click();
  await firstDeposit(page, 30);
  await expect(page.getByText("Deposited $30")).toBeVisible();
}

for (const [width, height] of [
  [390, 844],
  [1280, 900],
] as const) {
  test(`${width}px: every state looks right and axe finds nothing in either mode`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const [name, path] of [
      ["open", `${OPEN}?demo`],
      ["closed", `${CLOSED}?demo`],
      ["resolved", `${RESOLVED}?demo`],
      ["admin", `${CLOSED}?demo=admin`],
    ] as const) {
      await page.goto(path);
      await ready(page);
      await shot(page, `${name}-${width}`);
      expect(await problems(page), `${name} public`).toEqual([]);
      await flip(page);
      await shot(page, `${name}-${width}-private`);
      expect(await problems(page), `${name} private`).toEqual([]);
      await flip(page);
    }
  });
}

test("buy at the best price, then see and cancel a waiting order", async ({ page }) => {
  await page.goto(`${OPEN}?demo`);
  const order = page.getByRole("complementary", { name: "Your order" });
  await order.getByRole("button", { name: /^Buy \d+ YES for \$/ }).click();
  await expect(page.getByText(/^Bought \d+ YES$/)).toBeVisible();

  await order.getByRole("button", { name: "Set my price" }).click();
  await order.getByRole("textbox", { name: "My price" }).fill("20");
  await order.getByRole("button", { name: /^Offer to buy \d+ YES at 20¢$/ }).click();
  await page.getByRole("button", { name: /^Cancel, \$/ }).click();
  await expect(page.getByText("Order cancelled")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Yours" })).toBeFocused();
});

test("a price in the book fills the ticket; a deep order warns", async ({ page }) => {
  await page.goto(`${OPEN}?demo&side=no`);
  const order = page.getByRole("complementary", { name: "Your order" });
  await expect(order.getByRole("radio", { name: /^No/ })).toBeChecked();
  await order.getByText("Tickets", { exact: true }).click();
  await order.getByRole("textbox", { name: "Tickets" }).fill("250");
  await expect(order.getByText(/This order reaches/)).toBeVisible();
  await shot(page, "deep-order-1280", false);
  await page
    .getByRole("button", { name: /^Sell NO at \d+¢/ })
    .first()
    .click();
  await expect(order.getByRole("radio", { name: "Sell" })).toBeChecked();
  await expect(order.getByText("You have no NO tickets here to sell.")).toBeVisible();
  await page
    .getByRole("button", { name: /^Buy NO at \d+¢/ })
    .first()
    .click();
  await expect(order.getByRole("textbox", { name: "My price" })).toBeVisible();
});

test("private: move notes, a failed step is retried, then the bet is placed", async ({ page }) => {
  test.setTimeout(50_000);
  await page.goto(`${OPEN}?demo&fail=sending`);
  await flip(page);
  const order = page.getByRole("complementary", { name: "Your order" });
  await expect(order.getByRole("link", { name: "Go to your vault" })).toBeVisible();
  await expect(order.getByText(/yours and spent ones included: 143/)).toBeVisible();
  await fillVault(page);
  await page.goBack();
  await order.getByRole("button", { name: /^Move \$10\.00 and buy \d+ YES/ }).click();
  await expect(order.getByRole("button", { name: "Try again" })).toBeVisible({ timeout: 15_000 });
  await shot(page, "private-failed-1280", false);
  await order.getByRole("button", { name: "Try again" }).click();
  await expect(order.getByText("Send your note")).toBeVisible();
  await shot(page, "private-progress-1280", false);
  await expect(page.getByText(/^Bought \d+ YES$/)).toBeVisible({ timeout: 15_000 });
  // What is left in the hidden account pays for a smaller bet without another note.
  await order.getByRole("textbox", { name: "Amount" }).fill("0");
  await order.getByRole("textbox", { name: "Amount" }).fill("1");
  await expect(order.getByText(/No notes to move/)).toBeHidden();
  await shot(page, "private-after-1280");
});

test("phone: the bar opens the ticket in a sheet", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${OPEN}?demo`);
  await ready(page);
  await shot(page, "bar-390", false);
  await page.getByRole("button", { name: /^Buy No \d+¢$/ }).click();
  const sheet = page.getByRole("dialog", { name: "Your order" });
  await expect(sheet.getByRole("radio", { name: /^No/ })).toBeChecked();
  await shot(page, "sheet-390", false);
  // The sheet fades in: until it has, its words are paler than they end up.
  await expect.poll(() => problems(page)).toEqual([]);
  await sheet.getByRole("button", { name: /^Buy \d+ NO for/ }).click();
  await expect(sheet).toBeHidden();
  // The toast stays clear of the buy buttons.
  const toast = page.getByText(/^Bought \d+ NO$/).locator("..");
  await toast.evaluate((x) => Promise.all(x.getAnimations().map((a) => a.finished)));
  const button = await page.getByRole("button", { name: /^Buy No \d+¢$/ }).boundingBox();
  const said = await toast.boundingBox();
  expect((said?.y ?? 0) + (said?.height ?? 0)).toBeLessThanOrEqual(button?.y ?? 0);
});

test("answer a closed market with a bond, then see what disagreeing costs", async ({ page }) => {
  await page.goto(`${CLOSED}?demo`);
  const result = page.getByRole("region", { name: "The result" });
  await result.getByText("No wins", { exact: true }).click();
  await result.getByRole("button", { name: "Answer NO for $20.00" }).click();
  await expect(result.getByText("It becomes the result unless somebody disagrees by")).toBeVisible();
  await expect(result.getByRole("button", { name: "Answer YES for $40.00" })).toBeVisible();
  await shot(page, "answered-1280");
  expect(await problems(page)).toEqual([]);
  await flip(page);
  await expect(result.getByText("Switch to public to settle this market.")).toBeVisible();
});

test("two admins decide after five answers", async ({ page }) => {
  await page.goto(`${CLOSED}?demo=admin`);
  // The demo's admin has no dollars of their own.
  await page.getByRole("button", { name: /GDEM/ }).click();
  await page.getByRole("button", { name: /test dollars/ }).click();
  await page.keyboard.press("Escape");
  const result = page.getByRole("region", { name: "The result" });
  await result.getByRole("button", { name: "Answer YES for $20.00" }).click();
  for (const [side, bond] of [
    ["NO", 40],
    ["YES", 80],
    ["NO", 160],
    ["YES", 320],
  ]) {
    await result.getByRole("button", { name: `Answer ${side} for $${bond}.00` }).click();
  }
  await expect(result.getByText("Two of three admins now decide, for good.")).toBeVisible();
  await result.getByText("No wins", { exact: true }).click();
  await result.getByRole("button", { name: "Vote NO" }).click();
  await expect(result.getByText("Voted NO", { exact: true })).toBeVisible();
  await shot(page, "admins-1280");
  expect(await problems(page)).toEqual([]);
});

test("keyboard alone: walk the chart and buy", async ({ page }) => {
  await page.goto(`${OPEN}?demo`);
  const chart = page.getByRole("slider", { name: /Price of YES/ });
  await chart.focus();
  const latest = await chart.getAttribute("aria-valuetext");
  await page.keyboard.press("Home");
  await expect(chart).toHaveAttribute("aria-valuenow", "1");
  await expect(chart).not.toHaveAttribute("aria-valuetext", latest as string);
  await shot(page, "chart-focus-1280", false);
  const buy = page.getByRole("button", { name: /^Buy \d+ YES for/ });
  for (let i = 0; i < 60 && !(await buy.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press("Tab");
  }
  await expect(buy).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/^Bought \d+ YES$/)).toBeVisible();
});

test("no sideways scroll at 360px, and a missing market says so", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const path of [OPEN, CLOSED, RESOLVED]) {
    await page.goto(`${path}?demo`);
    await ready(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(360);
  }
  await page.goto("/m/999?demo");
  await expect(page.getByRole("heading", { level: 1, name: "No such market" })).toBeVisible();
});

test("switching to public while notes move never bets from the wallet", async ({ page }) => {
  await page.goto(`${OPEN}?demo`);
  await flip(page);
  await fillVault(page);
  await page.goBack();
  const order = page.getByRole("complementary", { name: "Your order" });
  await order.getByRole("button", { name: /^Move \$10\.00 and buy/ }).click();
  await flip(page);
  // Longer than proving and sending the note, after which the bet would have gone out.
  await page.waitForTimeout(6500);
  await expect(page.getByText(/^Bought/)).toBeHidden();
  await expect(page.getByText("40 tickets of YES")).toBeVisible();
  await flip(page);
  await expect(order.getByText(/You switched mode, so the bet was not placed/)).toBeVisible();
});
