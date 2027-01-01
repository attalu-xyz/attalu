import { existsSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { Marked } from "marked";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

const GUIDE = resolve(import.meta.dirname, "../docs/guide");

/** The heading ids GitHub makes, so that one `#link` works there and in the app. */
const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N} _-]/gu, "")
    .replaceAll(" ", "-");

/** A page of `docs/guide` as HTML, made at build time: no Markdown library reaches the browser. */
function guide(): Plugin {
  return {
    name: "guide",
    transform(source, id) {
      if (dirname(id) !== GUIDE || !id.endsWith(".md")) return;
      let title = "";
      const marked = new Marked({
        renderer: {
          heading({ tokens, depth, text }) {
            // The app shows the title in its page header.
            if (depth === 1) {
              title = text;
              return "";
            }
            const at = slug(text);
            return `<h${depth} id="${at}"><a href="#${at}">${this.parser.parseInline(tokens)}</a></h${depth}>\n`;
          },
          link({ href, tokens }) {
            const words = this.parser.parseInline(tokens);
            if (/^(https?:|#)/.test(href)) return `<a href="${href}">${words}</a>`;
            const [path = "", hash] = href.split("#");
            const file = resolve(GUIDE, path);
            if (!path || !existsSync(file)) throw new Error(`${id}: dead link ${href}`);
            const page = relative(GUIDE, file).match(/^([^/]+)\.md$/)?.[1];
            if (page) return `<a href="/docs/${page}${hash ? `#${hash}` : ""}">${words}</a>`;
            // There is no public copy of the repository to link to.
            const name = relative(resolve(GUIDE, "../.."), file);
            return `${words} (<code>${name}</code> in the source code)`;
          },
          // What can scroll sideways must be reachable by keyboard.
          table(token) {
            const cells = (row: typeof token.header, tag: string) =>
              `<tr>${row.map((c) => `<${tag}>${this.parser.parseInline(c.tokens)}</${tag}>`).join("")}</tr>`;
            const body = token.rows.map((row) => cells(row, "td")).join("");
            return `<div class="scroll" tabindex="0"><table><thead>${cells(token.header, "th")}</thead><tbody>${body}</tbody></table></div>\n`;
          },
        },
      });
      const html = marked.parse(source, { async: false });
      return { code: `export default ${JSON.stringify({ title, html })};`, map: null, moduleType: "js" };
    },
  };
}

export default defineConfig({
  plugins: [react(), guide()],
  worker: { format: "es" },
  // The guide lies beside the app, not inside it.
  server: { fs: { allow: [".", GUIDE] } },
  test: { environment: "jsdom", include: ["src/**/*.test.{ts,tsx}"] },
});
