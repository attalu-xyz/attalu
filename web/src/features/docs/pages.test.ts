import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { FILES, ORDER } from "./pages";

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const ids = (page: string) => [...parse(FILES[page]?.html ?? "").querySelectorAll("[id]")].map((x) => x.id);

// A link to a missing file does not get this far: it fails the build of the page.
describe("guide", () => {
  it("lists every file, and only files", () => {
    expect(Object.keys(FILES).sort()).toEqual([...ORDER].sort());
  });

  it.each(Object.entries(FILES))("%s has a title, and links that lead somewhere", (name, page) => {
    expect(page.title).not.toBe("");
    expect(new Set(ids(name)).size).toBe(ids(name).length);
    for (const link of parse(page.html).querySelectorAll("a")) {
      const href = link.getAttribute("href") ?? "";
      if (href.startsWith("http")) continue;
      const [path = "", hash] = href.split("#");
      const to = path ? path.replace("/docs/", "") : name;
      expect(ORDER, href).toContain(to);
      if (hash) expect(ids(to), href).toContain(hash);
    }
  });

  it("gives the addresses the app uses on the test network", () => {
    // Vite refuses to import an env file, so it is read.
    const testnet = readFileSync(resolve(import.meta.dirname, "../../../.env.testnet"), "utf8");
    const addresses = testnet.match(/\bC[A-Z2-7]{55}\b/g) ?? [];
    expect(addresses).toHaveLength(5);
    for (const address of addresses) expect(FILES.developers?.html).toContain(address);
  });
});
