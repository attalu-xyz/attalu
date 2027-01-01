/**
 * The prover in a real Chromium. Needs cargo: the browser's proof is checked by the contract's
 * verifier. Serves the sources itself, so it needs no app page. The times it prints are measurements.
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";
import { createServer, type ViteDevServer } from "vite";

type Client = typeof import("../src/vault/prover/client");
type Trees = typeof import("../src/vault/prover/tree");
type Pkg = typeof import("../src/vault/prover/pkg/prover");

const web = fileURLToPath(new URL("..", import.meta.url));
const RUNS = Number(process.env.RUNS ?? 3);
let server: ViteDevServer;

test.describe.configure({ mode: "serial", timeout: 600_000 });

test.beforeAll(async () => {
  server = await createServer({
    root: web,
    logLevel: "error",
    optimizeDeps: { noDiscovery: true },
    server: { port: 0, hmr: false, watch: null },
  });
  await server.listen();
});
test.afterAll(() => server.close());

async function open(page: Page) {
  const url = `${server.resolvedUrls?.local[0]}prover-test`;
  await page.route(url, (route) =>
    route.fulfill({ contentType: "text/html", body: "<title>prover</title>" }),
  );
  await page.goto(url);
}

test("a proof made in the worker passes the contract's verifier", async ({ page }) => {
  await open(page);
  const out = await page.evaluate(
    async ({ runs, client, trees }) => {
      const { createProver }: Client = await import(client);
      const { createTree }: Trees = await import(trees);
      const prover = createProver();
      const random = () => crypto.getRandomValues(new Uint8Array(24));
      const sk = random();
      const tree = createTree(prover.parent);
      tree.append([await prover.leaf(random()), await prover.leaf(random()), await prover.leaf(sk)]);
      const { root, siblings } = await tree.path(2);
      const ctx = await prover.nullifier(random());

      const refused: string[] = [];
      const bad = [
        () => prover.leaf(new Uint8Array(23)),
        () => prover.parent(new Uint8Array(36).fill(255), ctx),
        () => prover.prove(sk, -1, siblings, ctx),
        () => prover.prove(sk, 2 ** 32, siblings, ctx),
        () => prover.prove(sk, 2, siblings.slice(1), ctx),
        () => prover.prove(sk, 2, [new Uint8Array(37), ...siblings.slice(1)], ctx),
        () => prover.prove(sk, 2, siblings, new Uint8Array(36).fill(255)),
      ];
      for (const call of bad)
        await call().then(
          () => {},
          (e: Error) => refused.push(e.message),
        );

      const times: number[] = [];
      const proofs: Awaited<ReturnType<typeof prover.prove>>[] = [];
      for (let i = 0; i < runs; i++) {
        const start = performance.now();
        proofs.push(await prover.prove(sk, 2, siblings, ctx));
        times.push(performance.now() - start);
      }
      const [first, second] = proofs as [(typeof proofs)[0], (typeof proofs)[0]];
      return {
        refused,
        times,
        publics: [...first.publics],
        proof: [...first.proof],
        other: [...second.proof],
        root: [...root],
        nullifier: [...(await prover.nullifier(sk))],
        ctx: [...ctx],
      };
    },
    { runs: RUNS, client: "/src/vault/prover/client.ts", trees: "/src/vault/prover/tree.ts" },
  );

  expect(out.refused).toHaveLength(7);
  expect(out.publics.slice(0, 36)).toEqual(out.root);
  expect(out.publics.slice(36, 72)).toEqual(out.nullifier);
  expect(out.publics.slice(80)).toEqual(out.ctx);
  // Fresh randomness in every proof.
  expect(out.other).not.toEqual(out.proof);
  report("worker", out.times);

  const file = test.info().outputPath("proof.bin");
  writeFileSync(file, Buffer.from([...out.publics, ...out.proof]));
  const manifest = fileURLToPath(new URL("../../prover/web/Cargo.toml", import.meta.url));
  const args = ["run", "-q", "--release", "--manifest-path", manifest, "--example", "verify", "--", file];
  const verdict = execFileSync("cargo", args, { encoding: "utf8" });
  expect(verdict).toContain("accepted");
  console.log(verdict.trim());
});

test("randomness is crypto.getRandomValues; memory, and time on a 4x slower CPU", async ({ page }) => {
  await open(page);
  // On the page itself: the throttle and the hook do not reach into a worker.
  const prove = (runs: number) =>
    page.evaluate(
      async ({ runs, path }) => {
        const pkg: Pkg = await import(path);
        const { memory } = await pkg.default();
        const zero = new Uint8Array(36 * 32);
        const real = crypto.getRandomValues.bind(crypto);
        let draws = 0;
        crypto.getRandomValues = <T extends ArrayBufferView>(a: T) => {
          draws++;
          return real(a as never) as T;
        };
        const times: number[] = [];
        for (let i = 0; i < runs; i++) {
          const start = performance.now();
          pkg.prove(zero.subarray(0, 24), 0, zero, zero.subarray(0, 36));
          times.push(performance.now() - start);
        }
        crypto.getRandomValues = () => {
          throw new Error("no randomness");
        };
        let without = "";
        try {
          pkg.prove(zero.subarray(0, 24), 0, zero, zero.subarray(0, 36));
        } catch (e) {
          without = String(e);
        }
        crypto.getRandomValues = real;
        return { times, draws, without, mib: memory.buffer.byteLength / 2 ** 20 };
      },
      { runs, path: "/src/vault/prover/pkg/prover.js" },
    );

  const fast = await prove(RUNS);
  expect(fast.draws).toBeGreaterThanOrEqual(RUNS);
  expect(fast.without).toContain("no system randomness");
  report("page", fast.times);
  console.log(`peak wasm memory ${fast.mib.toFixed(1)} MiB`);

  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  report("page, CPU throttled 4x", (await prove(RUNS)).times);
});

function report(what: string, times: number[]) {
  const sorted = times.map(Math.round).sort((a, b) => a - b);
  console.log(
    `prove, ${what}: median ${sorted[sorted.length >> 1]} ms, ${sorted[0]} to ${sorted.at(-1)} ms, ${sorted.length} runs`,
  );
}
