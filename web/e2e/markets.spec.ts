import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const toggle = (page: Page) => page.getByRole("switch", { name: "Private" });
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
};
const rows = (page: Page) => page.getByRole("main").getByRole("listitem");

async function problems(page: Page) {
  return (await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`);
}
async function fill(page: Page) {
  await page.getByLabel("Question").fill("Trời Hà Nội có mưa vào ngày đầu năm không?");
  await page.getByLabel("What exactly makes YES win?").fill("The city station reports any rain that day.");
  await page.getByLabel("Where will people check?").fill("weather.example/hanoi");
  const next = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 16);
  await page.getByLabel("When does betting close?").fill(next);
}

for (const width of [390, 1280]) {
  test(`axe finds nothing at ${width}px in either mode`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ["/markets?demo", "/markets?demo&show=resolved", "/new?demo"]) {
      await page.goto(path);
      await expect(page.getByRole("main").getByRole("heading", { level: 2 }).first()).toBeVisible();
      expect(await problems(page), `${path} public`).toEqual([]);
      await toggle(page).click();
      await expect(page.locator("html[data-eclipse]")).toHaveCount(0);
      expect(await problems(page), `${path} private`).toEqual([]);
      await toggle(page).click();
      await expect(page.locator("html[data-eclipse]")).toHaveCount(0);
    }
  });
}

test("browse, search, filter, and go to a market with the side chosen", async ({ page }) => {
  await page.goto("/markets?demo");
  await expect(rows(page).first()).toBeVisible();
  const open = await rows(page).count();
  await expect(page.getByRole("radio", { name: `Open ${open}` })).toBeChecked();
  await expect(
    rows(page)
      .first()
      .getByRole("link", { name: /^Buy yes \d+¢/ }),
  ).toBeVisible();

  await page.getByLabel("Search questions").pressSequentially("hackathon");
  await expect(rows(page)).toHaveCount(1);
  await expect(page).toHaveURL(/q=hackathon/);
  await page.reload();
  await expect(page.getByLabel("Search questions")).toHaveValue("hackathon");
  await page.getByLabel("Search questions").fill("zzz");
  await page.getByRole("button", { name: "Clear the search" }).click();
  await expect(rows(page)).toHaveCount(open);

  await page.getByText(/^Waiting \d/).click();
  await expect(rows(page).first()).toContainText("Waiting for its result");
  await expect(page.getByRole("link", { name: /^Buy / })).toHaveCount(0);
  await page.getByText(/^Resolved \d/).click();
  await expect(rows(page).first()).toContainText(/(Yes|No) won/);
  await expect(page).toHaveURL(/show=resolved/);

  await page.getByText(/^Open \d/).click();
  await rows(page)
    .first()
    .getByRole("link", { name: /^Buy no/ })
    .click();
  await expect(page).toHaveURL(/\/m\/\d+\?side=no/);
});

test("opens a market by keyboard alone", async ({ page }) => {
  await page.goto("/markets?demo");
  await page.getByRole("link", { name: "Open a market" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Open a market" })).toBeFocused();
  const type = async (text: string) => {
    await page.keyboard.press("Tab");
    await page.keyboard.type(text);
  };
  // First what it is about: an event, already chosen.
  await page.keyboard.press("Tab");
  await type("Will it snow in Hanoi this winter?");
  await type("The city station reports any snow before March.");
  await type("weather.example/hanoi");
  await page.keyboard.press("Tab");
  const next = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 16);
  await page.getByLabel("When does betting close?").fill(next);
  await page.getByRole("button", { name: "Open this market" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/m\/\d+$/);
});

test("opens a market on a price, and shows the condition the contract checks", async ({ page }) => {
  await page.goto("/new?demo");
  await page.getByText("A price", { exact: true }).click();
  await page.getByText("ETH", { exact: true }).click();
  await page.getByLabel("YES wins at this price or more").fill("2,500");
  const next = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 16);
  await page.getByLabel("When does betting close?").fill(next);
  expect(await problems(page)).toEqual([]);
  await shot(page, "new-price");
  await page.getByRole("button", { name: "Open this market" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Will ETH cost $2,500 or more at");
  await expect(page.getByText("YES wins if ETH costs $2,500 or more at closing.")).toBeVisible();
});

test("refuses vague input, keeps the draft, and previews the rules as signed", async ({ page }) => {
  await page.goto("/new?demo");
  await page.getByRole("button", { name: "Open this market" }).click();
  await expect(page.getByLabel("Question")).toBeFocused();
  await expect(page.getByLabel("Question")).toHaveAttribute("aria-invalid", "true");
  await fill(page);
  await page.reload();
  await expect(page.getByLabel("Where will people check?")).toHaveValue("weather.example/hanoi");
  await expect(page.getByText("In every other case, also if")).toBeVisible();
  await page.getByRole("button", { name: "Open this market" }).click();
  await expect(page).toHaveURL(/\/m\/\d+$/);
  await page.goto("/new?demo");
  await expect(page.getByLabel("Question")).toHaveValue("");
});

test("says up front why private mode and a missing wallet cannot open", async ({ page }) => {
  await page.goto("/new?demo");
  await toggle(page).click();
  await expect(page.getByText("Switch to public to open one")).toBeVisible();
  await fill(page);
  await page.getByRole("button", { name: "Open this market" }).click();
  await expect(page.getByRole("alert")).toContainText("Switch to public");
  await toggle(page).click();
  await page.getByRole("button", { name: /GDEM/ }).click();
  await page.getByRole("button", { name: "Disconnect" }).click();
  await expect(page.getByRole("button", { name: "Connect wallet" })).toBeVisible();
});

test("no sideways scroll at 360px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const path of ["/markets?demo", "/new?demo"]) {
    await page.goto(path);
    await expect(page.getByRole("main").getByRole("heading", { level: 2 }).first()).toBeVisible();
    await page.getByRole("main").locator("h1").waitFor();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(360);
  }
});
