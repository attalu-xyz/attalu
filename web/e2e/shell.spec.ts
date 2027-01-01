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
  await page.goto("/markets?demo");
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

test("the second night falls like the first: the day page stays until the shadow reaches it", async ({
  page,
}) => {
  await page.goto("/markets?demo");
  for (let flip = 0; flip < 5; flip++) {
    // Just after the start, whatever lies outside the shadow must still be the old page.
    const old = await toggle(page).evaluate(async (button: HTMLButtonElement) => {
      const start = document.startViewTransition;
      const seen = new Promise<{ clip: string; filter: string }>((resolve) => {
        document.startViewTransition = (update) => {
          const transition = start.call(document, update);
          transition.ready.then(() =>
            requestAnimationFrame(() => {
              const style = getComputedStyle(document.documentElement, "::view-transition-old(root)");
              resolve({ clip: style.clipPath, filter: style.filter });
            }),
          );
          return transition;
        };
      });
      button.click();
      const result = await seen;
      document.startViewTransition = start;
      return result;
    });
    const radius = old.clip === "none" ? Number.POSITIVE_INFINITY : Number.parseFloat(old.clip.slice(7));
    expect(radius, `flip ${flip}`).toBeGreaterThan(800);
    await expect(leftovers(page)).toHaveCount(0);
  }
});

for (const width of [320, 360, 390, 1280]) {
  test(`a flip moves nothing in the header at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const boxes = () =>
      page.locator("header :is(a, button)").evaluateAll((all) =>
        all.map((x) => {
          const { x: left, y, width, height } = x.getBoundingClientRect();
          return [left, y, width, height].map(Math.round);
        }),
      );
    for (const path of ["/markets?demo", "/vault?demo"]) {
      await page.goto(path);
      await expect(page.locator("h1")).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const day = await boxes();
      await toggle(page).click();
      await expect(toggle(page)).toBeChecked();
      expect(await boxes(), path).toEqual(day);
      await toggle(page).click();
    }
  });
}

test("fast double flips end in the last choice", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/markets?demo");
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
  await page.goto("/markets?demo");
  await toggle(page).click();
  await expect(html(page)).toHaveAttribute("data-mode", "private");
  await expect(leftovers(page)).toHaveCount(0);
});

test("without view transitions the mode still changes and the veil goes away", async ({ page }) => {
  await page.addInitScript(() => Object.assign(document, { startViewTransition: undefined }));
  await page.goto("/markets?demo");
  await toggle(page).click();
  await expect(html(page)).toHaveAttribute("data-mode", "private");
  await expect(leftovers(page)).toHaveCount(0);
});

test("keyboard alone: skip, move, flip, and the dialog gives focus back", async ({ page }) => {
  await page.goto("/markets?demo");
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

for (const width of [320, 360, 390]) {
  test(`at ${width}px the sun has its name and nothing scrolls sideways`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    for (const path of ["/markets?demo", "/kit?demo", "/nowhere?demo"]) {
      await page.goto(path);
      await expect(page.locator("h1")).toBeVisible();
      await expect(toggle(page).getByText("Private", { exact: true })).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(
        width,
      );
    }
  });
}

test("the tab is named after the screen, on a direct load and after a click", async ({ page }) => {
  await page.goto("/markets?demo");
  await expect(page).toHaveTitle("Markets · Totality");
  const link = page.getByRole("main").getByRole("heading", { level: 2 }).first().getByRole("link");
  const question = await link.innerText();
  await link.click();
  await expect(page).toHaveTitle(`${question} · Totality`);
  await page.reload();
  await expect(page).toHaveTitle(`${question} · Totality`);
});

test("the second click of a double click does not close the dialog it opened", async ({ page }) => {
  await page.goto("/kit?demo");
  const dialog = page.getByRole("dialog", { name: "Buy yes" });
  // The corner of the page is backdrop once the dialog is up.
  await page.getByRole("button", { name: "Open the ticket" }).click();
  await page.mouse.click(5, 5);
  await expect(dialog).toBeVisible();
  await page.waitForTimeout(400);
  await page.mouse.click(5, 5);
  await expect(dialog).toBeHidden();
});
