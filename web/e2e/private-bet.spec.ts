/**
 * One private bet from deposit to payout, in the real app against the local network only.
 * Needs `scripts/local.sh up`, CHAIN_ADMIN_SECRET and CHAIN_ISSUER_SECRET of that network, and
 * VITE_DEV_WALLET_SECRET and VITE_FRIENDBOT_URL for the app (in `.env.local` or the environment).
 */
import { existsSync, readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import {
  Asset,
  BASE_FEE,
  Keypair,
  Operation,
  rpc,
  StrKey,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";
import { chainExchange } from "../src/exchange/chain";
import { DOLLAR } from "../src/exchange/exchange";
import { keySigner } from "../src/vault/chain";
import { keysOf } from "../src/vault/recovery";

const file = new URL("../.env.local", import.meta.url);
const env: Record<string, string | undefined> = {
  ...Object.fromEntries(
    (existsSync(file) ? readFileSync(file, "utf8") : "")
      .split("\n")
      .filter((line) => line.startsWith("VITE_"))
      .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
  ),
  ...process.env,
};
const LOCAL = "Standalone Network ; February 2017";
/** How long the market stays open, long enough for three bets. */
const OPEN_SECONDS = 150;

test.use({ viewport: { width: 1280, height: 900 }, contextOptions: { reducedMotion: "reduce" } });

/** Every byte a request or a transaction carries, with its base64 parts decoded. */
function bytesOf(value: unknown, out: Buffer[] = []): Buffer[] {
  if (typeof value === "string") {
    out.push(Buffer.from(value));
    if (/^[A-Za-z0-9+/]{40,}={0,2}$/.test(value)) out.push(Buffer.from(value, "base64"));
  } else if (value && typeof value === "object") {
    for (const part of Object.values(value)) bytesOf(part, out);
  }
  return out;
}
const mentions = (parts: Buffer[], address: string) =>
  parts.some((p) => p.includes(address) || p.includes(StrKey.decodeEd25519PublicKey(address)));

test("a private bet from deposit to payout", async ({ browser, page }) => {
  test.skip(!env.CHAIN_ADMIN_SECRET || !env.CHAIN_ISSUER_SECRET, "no local network keys");
  test.setTimeout(600_000);
  expect(env.VITE_NETWORK_PASSPHRASE).toBe(LOCAL);
  expect(new URL(env.VITE_RPC_URL as string).hostname).toMatch(/^(127\.0\.0\.1|localhost)$/);

  const rpcUrl = env.VITE_RPC_URL as string;
  const friendbot = env.VITE_FRIENDBOT_URL as string;
  const vaultId = env.VITE_VAULT_ID as string;
  const marketId = env.VITE_MARKET_ID as string;
  const tokenId = env.VITE_TOKEN_ID as string;
  const server = new rpc.Server(rpcUrl, { allowHttp: true });
  const exchange = chainExchange({ rpcUrl, passphrase: LOCAL, marketId, tokenId });
  const admin = Keypair.fromSecret(env.CHAIN_ADMIN_SECRET as string);
  const issuer = Keypair.fromSecret(env.CHAIN_ISSUER_SECRET as string);
  const wallet = Keypair.fromSecret(env.VITE_DEV_WALLET_SECRET as string);
  const maker = Keypair.random();
  const payout = Keypair.random();
  const usdc = new Asset("USDC", issuer.publicKey());
  const startLedger = (await server.getLatestLedger()).sequence;

  async function classic(source: Keypair, operation: xdr.Operation) {
    const account = await server.getAccount(source.publicKey());
    const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: LOCAL })
      .addOperation(operation)
      .setTimeout(60)
      .build();
    tx.sign(source);
    const sent = await server.sendTransaction(tx);
    expect((await server.pollTransaction(sent.hash, { attempts: 60 })).status).toBe("SUCCESS");
  }
  /** XLM, a trustline and `dollars` for a key of this test. */
  async function person(key: Keypair, dollars: number) {
    const known = await server.getAccount(key.publicKey()).then(
      () => true,
      () => false,
    );
    if (!known) expect((await fetch(`${friendbot}?addr=${key.publicKey()}`)).ok).toBe(true);
    await classic(key, Operation.changeTrust({ asset: usdc }));
    if (dollars) {
      const payment = { destination: key.publicKey(), asset: usdc, amount: String(dollars) };
      await classic(issuer, Operation.payment(payment));
    }
  }
  await person(wallet, 100);
  await person(maker, 100);
  await person(payout, 0);

  const closesAt = Math.floor(Date.now() / 1000) + OPEN_SECONDS;
  const market = await exchange.open(keySigner(admin, LOCAL), {
    question: "Does a private bet go through?",
    rules: "YES if this test reaches the payout. Every other case is NO.",
    source: "e2e/private-bet.spec.ts",
    closesAt,
  });
  // Somebody to buy from: NO at 40, so YES costs 60.
  await exchange.place(keySigner(maker, LOCAL), market, { action: "buy", side: "no", price: 40, qty: 200 });

  const requests: unknown[] = [];
  const timed: string[] = [];
  const said: string[] = [];
  /** What was sent, in order. */
  const calls: string[] = [];
  /** How long each line of the progress list was the current one. */
  let step = { label: "", since: 0 };
  await page.exposeFunction("currentStep", (label: string) => {
    if (step.label) timed.push(`  ${step.label}: ${((Date.now() - step.since) / 1000).toFixed(1)}s`);
    step = { label, since: Date.now() };
  });
  await page.addInitScript(() => {
    let last = "";
    new MutationObserver(() => {
      const now = document.querySelector('li[aria-current="step"] div span')?.textContent ?? "";
      if (now === last) return;
      last = now;
      (window as unknown as { currentStep(label: string): void }).currentStep(now);
    }).observe(document, { subtree: true, childList: true, attributes: true });
  });
  function watch(target: Page) {
    target.on("request", (request) => {
      if (!request.url().startsWith(new URL(rpcUrl).origin)) return;
      const body = request.postDataJSON() ?? null;
      requests.push({ url: request.url(), body });
      calls.push(kind(body));
    });
    target.on("console", (m) => said.push(m.text()));
    target.on("pageerror", (e) => said.push(String(e)));
  }
  /** "spend", "deposit", "bid", … for a transaction sent, else the RPC method. */
  function kind(body: { method?: string; params?: { transaction?: string } } | null) {
    if (body?.method !== "sendTransaction") return body?.method ?? "friendbot";
    const tx = TransactionBuilder.fromXDR(body.params?.transaction as string, LOCAL);
    const [op] = "operations" in tx ? tx.operations : [];
    return op?.type === "invokeHostFunction" && op.func.type === "hostFunctionTypeInvokeContract"
      ? op.func.invokeContract.functionName.toString()
      : (op?.type ?? "");
  }
  const sentSpends = () => calls.filter((c) => c === "spend").length;
  async function time(name: string, work: () => Promise<unknown>) {
    const start = Date.now();
    await work();
    timed.push(`${name} ${((Date.now() - start) / 1000).toFixed(1)}s`);
  }

  const toggle = (p: Page) => p.getByRole("switch", { name: "Private" });
  const notesLeft = (p: Page, n: number) =>
    expect(p.getByText(`${n} ${n === 1 ? "note" : "notes"} left, $${n * 10}.00`)).toBeVisible({
      timeout: 60_000,
    });
  async function deposit(dollars: number, notes: number) {
    await page.goto("/vault");
    const connect = page.getByRole("button", { name: "Connect wallet" });
    const amount = page.getByRole("textbox", { name: "Amount" });
    // Only the first time: a reload comes back to the same wallet.
    await expect(connect.or(amount)).toBeVisible();
    if (await connect.isVisible()) {
      await connect.click();
      await page.getByRole("button", { name: "Test person" }).click();
    }
    const short = `${wallet.publicKey().slice(0, 4)}…${wallet.publicKey().slice(-4)}`;
    // Private mode keeps the address off the screen.
    const connected = (await toggle(page).isChecked()) ? "Wallet" : short;
    await expect(page.getByRole("button", { name: connected, exact: true })).toBeVisible();
    await amount.fill(String(dollars));
    await amount.blur();
    await time(`deposit $${dollars}`, async () => {
      await page.getByRole("button", { name: `Deposit $${dollars}` }).click();
      await notesLeft(page, notes);
    });
  }

  // Deposit, after saving the phrase.
  watch(page);
  await page.goto("/vault");
  await page.getByRole("button", { name: "Show recovery phrase" }).click();
  const listed = page.getByRole("list", { name: "Your recovery phrase" }).locator("li");
  await expect(listed).toHaveCount(12);
  const words = await listed.allInnerTexts();
  await page.getByRole("button", { name: "I wrote it down" }).click();
  for (const group of await page.getByRole("group", { name: /^Word / }).all()) {
    const n = Number((await group.locator("legend").innerText()).replace("Word ", ""));
    await group.getByRole("radio", { name: words[n - 1], exact: true }).focus();
    await page.keyboard.press("Space");
  }
  await page.getByRole("button", { name: "Confirm the words" }).click();
  await expect(page.getByText("Saved. These words")).toBeVisible();
  const phrase = words.join(" ");
  const keys = keysOf(phrase, LOCAL, vaultId);
  const hidden = Keypair.fromRawEd25519Seed(keys.accountSeed(market) as Buffer).publicKey();
  const of = (who: string) => exchange.account(who);
  const tickets = async (who: string) =>
    (await of(who)).positions.find((p) => p.marketId === market)?.yes ?? 0;

  await deposit(20, 2);

  // One note, one bet.
  async function order(dollars: number) {
    await toggle(page)
      .isChecked()
      .then((on) => (on ? undefined : toggle(page).click()));
    await page.goto(`/m/${market}`);
    const amount = page.locator("#ticket").getByRole("textbox", { name: "Amount" });
    await amount.fill(String(dollars));
    await amount.blur();
  }
  const go = () => page.locator("#ticket").getByRole("button", { name: /^Move \$.* and buy/ });
  const bought = (n: number) => expect(page.getByText(`Bought ${n} YES`)).toBeVisible({ timeout: 90_000 });

  await order(5);
  await expect(go()).toHaveText("Move $10.00 and buy 8 YES for $4.80");
  await time("move 1 note and bet", async () => {
    await go().click();
    await bought(8);
  });
  expect([await tickets(hidden), await tickets(wallet.publicKey())]).toEqual([8, 0]);
  expect((await of(hidden)).balance).toBe((DOLLAR * 52n) / 10n);

  // Two notes, the second request never arrives: "Try again" moves only that one.
  await deposit(40, 5);
  await order(20);
  await expect(go()).toHaveText("Move $20.00 and buy 33 YES for $19.80");
  let spends = 0;
  await page.route("**/rpc", (route) =>
    kind(route.request().postDataJSON()) === "spend" && ++spends === 2 ? route.abort() : route.fallback(),
  );
  await go().click();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible({ timeout: 90_000 });
  expect((await of(hidden)).balance).toBe((DOLLAR * 152n) / 10n);
  await page.getByRole("button", { name: "Try again" }).click();
  await bought(33);
  await page.unrouteAll();
  expect(spends).toBe(3);
  expect([await tickets(hidden), (await of(hidden)).balance]).toEqual([41, (DOLLAR * 54n) / 10n]);

  // Reload as soon as the node has taken the first of two notes.
  await order(20);
  const before = sentSpends();
  const taken = page.waitForResponse((r) => kind(r.request().postDataJSON()) === "spend", {
    timeout: 90_000,
  });
  await go().click();
  await taken;
  await page.reload();
  expect(sentSpends()).toBe(before + 1);
  await time("after a reload: move the rest and bet", async () => {
    await go().click();
    await bought(33);
  });
  // Six notes: five moved, one left, and the money adds up to the cent.
  expect([await tickets(hidden), (await of(hidden)).balance]).toEqual([74, (DOLLAR * 56n) / 10n]);
  await page.goto("/vault");
  await notesLeft(page, 1);

  // A fresh browser with the phrase alone.
  const fresh = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  const again = await fresh.newPage();
  watch(again);
  await again.goto("/vault");
  await again.getByText("Use a recovery phrase you already have").click();
  await again.getByRole("textbox", { name: "Recovery phrase" }).fill(phrase);
  await time("restore: find the notes", async () => {
    await again.getByRole("button", { name: "Restore from this phrase" }).click();
    await notesLeft(again, 1);
  });
  await toggle(again).click();
  await again.goto("/portfolio");
  await time("restore: find the hidden account", () =>
    expect(again.getByRole("link", { name: "Does a private bet go through?" }).first()).toBeVisible({
      timeout: 90_000,
    }),
  );

  // Resolve, claim, pay out to an address that has never been near any of this.
  await again.waitForTimeout(Math.max(0, closesAt * 1000 - Date.now()));
  // The ledger's clock decides, and it may trail ours.
  await expect(() => exchange.resolve(keySigner(admin, LOCAL), market, "yes")).toPass({ timeout: 90_000 });
  console.log(`resolved ${Math.round(Date.now() / 1000) - closesAt}s after closing`);
  await again.reload();
  await again.getByRole("button", { name: "Claim $74.00" }).click({ timeout: 90_000 });
  await again.getByRole("button", { name: "Withdraw $79.60" }).click({ timeout: 90_000 });
  await again.getByRole("textbox", { name: "Address" }).fill(payout.publicKey());
  await again.getByRole("button", { name: "Send $79.60" }).click();
  await expect
    .poll(async () => (await of(payout.publicKey())).wallet, { timeout: 60_000 })
    .toBe((DOLLAR * 796n) / 10n);
  await fresh.close();

  // Nothing the browser sent names the wallet together with a hidden account.
  const everyHidden = (await exchange.markets()).map(({ id }) =>
    Keypair.fromRawEd25519Seed(keys.accountSeed(id) as Buffer).publicKey(),
  );
  for (const request of requests) {
    const parts = bytesOf(request);
    if (mentions(parts, wallet.publicKey())) {
      expect(everyHidden.filter((h) => mentions(parts, h))).toEqual([]);
    }
  }
  expect(requests.some((r) => mentions(bytesOf(r), hidden))).toBe(true);
  for (const line of said) for (const secret of [phrase, hidden]) expect(line).not.toContain(secret);

  // Nor does any transaction, in its source, signatures, arguments, events or changes.
  const transactions: Record<string, unknown>[] = [];
  let answered: { transactions: Record<string, unknown>[]; cursor: string };
  let cursor: string | undefined;
  do {
    const pagination = { limit: 200, cursor };
    const params = cursor ? { pagination } : { startLedger, pagination };
    const answer = await fetch(rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransactions", params }),
    });
    answered = (await answer.json()).result;
    transactions.push(...answered.transactions);
    cursor = answered.cursor;
  } while (answered.transactions.length === 200);

  const own = { hidden: 0, wallet: 0 };
  const sources: Record<string, number> = {};
  for (const t of transactions) {
    const parts = bytesOf(t);
    const [h, w] = [mentions(parts, hidden), mentions(parts, wallet.publicKey())];
    expect(h && w).toBe(false);
    own.hidden += h ? 1 : 0;
    own.wallet += w ? 1 : 0;
    const envelope = xdr.TransactionEnvelope.fromXDR(t.envelopeXdr as string, "base64");
    expect(envelope.type).toBe("envelopeTypeTx");
    const tx = TransactionBuilder.fromXDR(t.envelopeXdr as string, LOCAL);
    if (!("source" in tx) || tx.source !== hidden) continue;
    // Its own fee, its own single signature, and nobody else asked to authorize anything.
    const hint = Buffer.from(Keypair.fromPublicKey(hidden).signatureHint()).toString("hex");
    expect(tx.signatures.map((s) => s.hint.toString())).toEqual([hint]);
    const [op] = tx.operations;
    if (op?.type !== "invokeHostFunction" || op.func.type !== "hostFunctionTypeInvokeContract") continue;
    expect((op.auth ?? []).map((a) => a.credentials.type)).not.toContain("sorobanCredentialsAddress");
    const name = op.func.invokeContract.functionName.toString();
    if (t.status === "SUCCESS") sources[name] = (sources[name] ?? 0) + 1;
  }
  expect(sources).toEqual({ spend: 5, bid: 3, claim: 1, withdraw: 1 });
  console.log(timed.join("\n"));
  console.log(
    `transactions read ${transactions.length}, naming the hidden account ${own.hidden}, the wallet ${own.wallet}, both 0; requests checked ${requests.length}`,
  );
  console.log("sent by the hidden account", JSON.stringify(sources));
});
