import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const html = (page: Page) => page.locator("html");
const settled = (page: Page) => expect(page.locator(".corona, .veil, html[data-eclipse]")).toHaveCount(0);
const cover = (page: Page) => page.getByRole("button", { name: "Cover the sun" });
const uncover = (page: Page) => page.getByRole("button", { name: "Bring back the day" });
const headline = (page: Page, end: string) =>
  page.getByRole("heading", { level: 1, name: `The market sees every future. ${end}` });
const receipt = (page: Page, mode: string) =>
  page.getByRole("figure").filter({ has: page.getByRole("heading", { name: `Bet in ${mode}` }) });

async function problems(page: Page) {
  return (await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`);
}
const loaded = (page: Page) =>
  expect(page.getByRole("region", { name: "Open now" }).getByRole("listitem")).toHaveCount(3);

for (const width of [390, 1280]) {
  test(`axe finds nothing at ${width}px in either mode`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 500 ? 844 : 800 });
    await page.goto("/?demo");
    await loaded(page);
    expect(await problems(page), "public").toEqual([]);
    await cover(page).click();
    await settled(page);
    expect(await problems(page), "private").toEqual([]);
  });
}

test("the sun flips the mode by mouse and by keyboard, and the story follows without a jump", async ({
  page,
}) => {
  await page.goto("/?demo");
  await loaded(page);
  await expect(headline(page, "It sees you too.")).toBeVisible();
  await expect(receipt(page, "public")).toHaveAttribute("aria-current", "true");
  await expect(receipt(page, "public")).toContainText("your wallet");
  await expect(receipt(page, "private").getByRole("deletion")).toContainText("GBXQ…F3KD");
  await expect(receipt(page, "private")).toContainText("GC7R…4KQM");
  const tall = () => page.evaluate(() => document.documentElement.scrollHeight);
  const before = await tall();

  await cover(page).click();
  await expect(html(page)).toHaveAttribute("data-mode", "private");
  await settled(page);
  await expect(headline(page, "It doesn't see you.")).toBeVisible();
  await expect(receipt(page, "private")).toHaveAttribute("aria-current", "true");
  await expect(receipt(page, "public")).not.toHaveAttribute("aria-current");
  expect(await tall()).toBe(before);

  await uncover(page).focus();
  await page.keyboard.press("Enter");
  await expect(html(page)).toHaveAttribute("data-mode", "public");
  await settled(page);
  await expect(cover(page)).toBeFocused();
  await page.keyboard.press("Space");
  await expect(html(page)).toHaveAttribute("data-mode", "private");
});

test("no wallet and no second switch on this page, both on the next", async ({ page }) => {
  await page.goto("/?demo");
  await loaded(page);
  const header = page.getByRole("banner");
  await expect(header.getByRole("button")).toHaveCount(0);
  await expect(header.getByRole("switch")).toHaveCount(0);
  await page.getByRole("link", { name: "See the markets" }).click();
  await expect(header.getByRole("switch", { name: "Private" })).toBeVisible();
  await expect(header.getByRole("button")).toHaveCount(1);
});

test("without a network the way to the demo is a link", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Try it with pretend money" }).click();
  await expect(page.getByRole("banner").getByText("Demo: pretend money")).toBeVisible();
});

test("what is only true before mainnet is said once, in the bar on top", async ({ page }) => {
  await page.goto("/?demo");
  await loaded(page);
  // The roadmap may name mainnet, the audit and the admin as milestones (CODING_STANDARDS.md); nothing else may.
  const before = /test money|audited|pretend|admin/i;
  const roadmap = page.getByRole("region", { name: "Where Attalu goes next" }).getByText(before);
  const all = await page.getByText(before).count();
  expect(all - (await roadmap.count())).toBe(1);
  await expect(page.getByRole("banner").getByText("Demo: pretend money")).toBeVisible();
});

test("links lead to the markets, a market and the vault, and the brand back", async ({ page }) => {
  await page.goto("/?demo");
  await loaded(page);
  await page.getByRole("link", { name: "See the markets" }).click();
  await expect(page).toHaveURL(/\/markets$/);
  await expect(page.getByRole("heading", { level: 1, name: "Markets" })).toBeFocused();
  await page.getByRole("link", { name: "Attalu" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page).toHaveTitle("Attalu");
  await page.getByRole("link", { name: "See all markets" }).click();
  await expect(page).toHaveURL(/\/markets$/);
  await page.goBack();
  await page
    .getByRole("region", { name: "Open now" })
    .getByRole("listitem")
    .first()
    .getByRole("heading")
    .getByRole("link")
    .click();
  await expect(page).toHaveURL(/\/m\/\d+$/);
  await page.goBack();
  await page.getByRole("link", { name: "Count the deposits in the vault" }).click();
  await expect(page).toHaveURL(/\/vault$/);
});

for (const [width, height] of [
  [1280, 800],
  [390, 844],
] as const) {
  test(`the next section peeks into the first ${width}x${height} screen`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/?demo");
    const next = page.getByRole("heading", { name: "Open now" });
    await expect(next).toBeInViewport();
    // On a phone the sun is cut off by the edge; its words are not.
    await expect(cover(page)).toBeInViewport({ ratio: 0.7 });
    await expect(cover(page).getByText("Cover the sun")).toBeInViewport({ ratio: 1 });
  });
}

test("no sideways scroll at 360px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/?demo");
  await loaded(page);
  for (const mode of ["public", "private"]) {
    expect(await page.evaluate(() => document.documentElement.scrollWidth), mode).toBeLessThanOrEqual(360);
    if (mode === "public") await cover(page).click();
    await settled(page);
  }
});

test("the crowd is counted, and the footer and tab bar lead on", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?demo");
  await expect(page.getByRole("region", { name: "Hiding takes a crowd" })).toContainText(
    "143deposits to hide among",
  );
  const docs = page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Docs" });
  await expect(docs).toBeVisible();
  await page.getByRole("contentinfo").getByRole("link", { name: "Private mode" }).click();
  await expect(page).toHaveURL(/\/docs\/private-mode$/);
});
