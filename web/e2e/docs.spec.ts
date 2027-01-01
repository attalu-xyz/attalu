import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const PAGES = ["start", "markets", "private-mode", "developers", "questions"];
const h1 = (page: Page, name: string) => page.getByRole("heading", { level: 1, name, exact: true });
const list = (page: Page) => page.getByRole("navigation", { name: "Docs" });

async function problems(page: Page) {
  return (await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`);
}

for (const width of [390, 1280]) {
  test(`axe finds nothing at ${width}px in either mode`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const mode of ["public", "private"]) {
      for (const name of PAGES) {
        await page.goto(`/docs/${name}?demo`);
        await expect(page.locator("h1")).toBeVisible();
        await expect(page.locator("html")).toHaveAttribute("data-mode", mode);
        expect(await problems(page), `${name} ${mode}`).toEqual([]);
      }
      if (mode === "public") {
        await page.getByRole("switch", { name: "Private" }).click();
        await expect(page.locator("html")).toHaveAttribute("data-mode", "private");
      }
    }
  });
}

test("the footer leads in, and the list, the text and previous/next move through", async ({ page }) => {
  await page.goto("/markets?demo");
  await page.getByRole("contentinfo").getByRole("link", { name: "Start here" }).click();
  await expect(h1(page, "Start here")).toBeFocused();
  await expect(list(page).getByRole("link", { name: "Start here" })).toHaveAttribute("aria-current", "page");
  // A reload would lose this.
  await page.evaluate(() => Object.assign(window, { kept: true }));
  await list(page).getByRole("link", { name: "Markets" }).click();
  await expect(h1(page, "Markets")).toBeFocused();
  await expect(page).toHaveTitle("Markets · Attalu");
  const turn = page.getByRole("navigation", { name: "Previous and next page" });
  await turn.getByRole("link", { name: "Next Private mode" }).click();
  await expect(h1(page, "Private mode")).toBeVisible();
  await turn.getByRole("link", { name: "Previous Markets" }).click();
  await expect(h1(page, "Markets")).toBeVisible();
  // A link inside the text, to a heading of another page.
  await list(page).getByRole("link", { name: "Questions" }).click();
  await page.getByRole("link", { name: "merge the pair" }).click();
  await expect(page).toHaveURL(/\/docs\/markets#merge-a-pair$/);
  await expect(page.getByRole("heading", { name: "Merge a pair" })).toBeInViewport();
  expect(await page.evaluate(() => "kept" in window)).toBe(true);
});

test("a heading has a link to itself, and the link opens there", async ({ page }) => {
  await page.goto("/docs/markets?demo");
  await page.getByRole("link", { name: "Claim your winnings" }).click();
  await expect(page).toHaveURL(/#claim-your-winnings$/);
  await page.goto("/docs/private-mode?demo#what-still-leaks");
  await expect(page.getByRole("heading", { name: "What still leaks" })).toBeInViewport();
});

test("the vault page leads to private mode", async ({ page }) => {
  await page.goto("/vault?demo");
  await page.getByRole("link", { name: "What private mode hides, and what it does not" }).click();
  await expect(h1(page, "Private mode")).toBeVisible();
});

test("a page nobody wrote is not found", async ({ page }) => {
  await page.goto("/docs/nothing?demo");
  await expect(h1(page, "Nothing here")).toBeVisible();
});

test("no sideways scroll at 360px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const name of PAGES) {
    await page.goto(`/docs/${name}?demo`);
    await expect(page.locator("h1")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(360);
  }
});
