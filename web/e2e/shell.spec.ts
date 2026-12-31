import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const toggle = (page: Page) => page.getByRole("switch", { name: "Private" });
const html = (page: Page) => page.locator("html");
const leftovers = (page: Page) => page.locator(".corona, .veil, html[data-eclipse]");

async function problems(page: Page) {
  return (await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`);
}

for (const width of [390, 1280]) {
  test.describe(`${width}px`, () => {
    test.use({ viewport: { width, height: 800 } });

    test("axe finds nothing in either mode", async ({ page }) => {
      for (const path of ["/markets?demo", "/kit?demo", "/nowhere?demo"]) {
        await page.goto(path);
        await expect(page.locator("h1")).toBeVisible();
        expect(await problems(page), `${path} public`).toEqual([]);
        await toggle(page).click();
        await expect(leftovers(page)).toHaveCount(0);
        expect(await problems(page), `${path} private`).toEqual([]);
        await toggle(page).click();
        await expect(leftovers(page)).toHaveCount(0);
      }
    });
  });
}

test("the eclipse does not run on load, ends clean and leaves the page clickable", async ({ page }) => {
  await page.goto("/?demo");
  await expect(html(page)).toHaveAttribute("data-mode", "public");
  await expect(leftovers(page)).toHaveCount(0);
  await toggle(page).click();
  await expect(html(page)).toHaveAttribute("data-eclipse", "private");
  await expect(page.locator(".corona")).toHaveCount(1);
  await expect(leftovers(page)).toHaveCount(0);
  await page.getByRole("link", { name: "Vault", exact: true }).click();
  await expect(page).toHaveURL(/vault/);
  await page.goto("/vault?demo");
  await expect(html(page)).toHaveAttribute("data-mode", "private");
  await expect(toggle(page)).toBeChecked();
  await expect(leftovers(page)).toHaveCount(0);
});

test("fast double flips end in the last choice", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/?demo");
  await toggle(page).waitFor();
  // Both in one task, then one in the middle of the sweep.
  await toggle(page).evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await expect(html(page)).toHaveAttribute("data-mode", "public");
  await expect(leftovers(page)).toHaveCount(0);
  for (const times of [2, 3]) {
    for (let i = 0; i < times; i++) {
      await toggle(page).click();
      await page.waitForTimeout(150);
    }
    const mode = times === 2 ? "public" : "private";
    await expect(html(page)).toHaveAttribute("data-mode", mode);
    await expect(toggle(page)).toHaveAttribute("aria-checked", String(mode === "private"));
    await expect(leftovers(page)).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

test("reduced motion cross-fades without a shadow", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?demo");
  await toggle(page).click();
  await expect(html(page)).toHaveAttribute("data-mode", "private");
  await expect(leftovers(page)).toHaveCount(0);
});

test("without view transitions the mode still changes and the veil goes away", async ({ page }) => {
  await page.addInitScript(() => Object.assign(document, { startViewTransition: undefined }));
  await page.goto("/?demo");
  await toggle(page).click();
  await expect(html(page)).toHaveAttribute("data-mode", "private");
  await expect(leftovers(page)).toHaveCount(0);
});

test("keyboard alone: skip, move, flip, and the dialog gives focus back", async ({ page }) => {
  await page.goto("/?demo");
  await toggle(page).waitFor();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.getByRole("link", { name: "Portfolio" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Portfolio" })).toBeFocused();
  await toggle(page).focus();
  await page.keyboard.press("Space");
  await expect(toggle(page)).toBeChecked();

  await page.goto("/kit?demo");
  const opener = page.getByRole("button", { name: "Open the ticket" });
  await opener.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Buy yes" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();

  await page.getByRole("tab", { name: "Open" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Waiting" })).toBeFocused();
  await page.getByRole("radio", { name: "Yes" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "No" })).toBeChecked();
});

test("no sideways scroll at 360px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const path of ["/markets?demo", "/kit?demo", "/nowhere?demo"]) {
    await page.goto(path);
    await expect(page.locator("h1")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(360);
  }
});
