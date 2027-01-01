/**
 * One private bet from deposit to payout, in the real app: on the local network of `scripts/local.sh`,
 * or with NETWORK=testnet on the test network. Needs CHAIN_ISSUER_SECRET of it, and its relayer:
 * `scripts/local.sh relayer` or `scripts/testnet.sh relayer`.
 */
import { expect, type Page, type Request, test } from "@playwright/test";
import {
  Address,
  Asset,
  BASE_FEE,
  Keypair,
  Operation,
  rpc,
  StrKey,
  TransactionBuilder,
  type xdr,
} from "@stellar/stellar-sdk";
import { chainExchange } from "../src/exchange/chain";
import { DOLLAR } from "../src/exchange/exchange";
import { accountOf } from "../src/vault/account";
import { keySigner } from "../src/vault/chain";
import { keysOf } from "../src/vault/recovery";
import { EXIT } from "../src/vault/vault";
import { network, shortOf, standInWallet } from "./network";
import { firstDeposit, showBalance } from "./vault-key";

const {
  passphrase: NET,
  rpcUrl,
  relayerUrl,
  friendbot,
  vaultId,
  accountsId,
  marketId,
  oracleId,
  tokenId,
} = network;
/** How long the market stays open, long enough for three bets. */
const OPEN_SECONDS = network.testnet ? 480 : 150;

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
const mentions = (parts: Buffer[], address: string) => {
  const raw = address.startsWith("C")
    ? StrKey.decodeContract(address)
    : StrKey.decodeEd25519PublicKey(address);
  return parts.some((p) => p.includes(address) || p.includes(raw));
};

test("a private bet from deposit to payout", async ({ browser, page }) => {
  const { CHAIN_ISSUER_SECRET } = process.env;
  test.skip(!network.ready || !CHAIN_ISSUER_SECRET, "no network keys");
  test.setTimeout(1_200_000);

  const server = new rpc.Server(rpcUrl, { allowHttp: true });
  const exchange = chainExchange({ rpcUrl, passphrase: NET, marketId, oracleId, tokenId });
  const issuer = Keypair.fromSecret(CHAIN_ISSUER_SECRET as string);
  const wallet = Keypair.random();
  const maker = Keypair.random();
  const payout = Keypair.random();
  const usdc = new Asset("USDC", issuer.publicKey());
  const startLedger = (await server.getLatestLedger()).sequence;

  async function classic(source: Keypair, operation: xdr.Operation) {
    const account = await server.getAccount(source.publicKey());
    const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: NET })
      .addOperation(operation)
      .setTimeout(60)
      .build();
    tx.sign(source);
    const sent = await server.sendTransaction(tx);
    expect((await server.pollTransaction(sent.hash, { attempts: 120 })).status).toBe("SUCCESS");
  }
  /** XLM, a trustline and `dollars` for a key of this test. */
  async function person(key: Keypair, dollars: number) {
    expect((await fetch(`${friendbot}?addr=${key.publicKey()}`)).ok).toBe(true);
    // Friendbot answers before the node has the account.
    await expect(() => server.getAccount(key.publicKey())).toPass({ timeout: 30_000 });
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
  const market = await exchange.open(keySigner(maker, NET), {
    question: "Does a private bet go through?",
    rules: "YES if this test reaches the payout. Every other case is NO.",
    source: "e2e/private-bet.spec.ts",
    closesAt,
    // On the test network the oracles are real and quick; an answer has to stand for an hour there.
    target: network.testnet ? { asset: "BTC", price: DOLLAR } : undefined,
  });
  // Somebody to buy from: NO at 40, so YES costs 60.
  await exchange.place(keySigner(maker, NET), market, { action: "buy", side: "no", price: 40, qty: 200 });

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
      if (![rpcUrl, relayerUrl].some((url) => request.url().startsWith(new URL(url).origin))) return;
      const body = request.postData() ?? "";
      requests.push({ url: request.url(), body: body.startsWith("{") ? JSON.parse(body) : body });
      calls.push(kind(request));
    });
    target.on("console", (m) => said.push(m.text()));
    target.on("pageerror", (e) => said.push(String(e)));
  }
  /** "spend", "deposit", "bid", … for what is sent to the node or the relayer, else the RPC method. */
  function kind(request: Request) {
    const body = request.postData() ?? "";
    let sent = body;
    if (request.url().startsWith(relayerUrl)) {
      const path = new URL(request.url()).pathname;
      if (path !== "/pay") return path.slice(1);
    } else {
      const { method, params } = JSON.parse(body || "{}");
      if (method !== "sendTransaction") return method ?? "friendbot";
      sent = params.transaction;
    }
    const tx = TransactionBuilder.fromXDR(sent, NET);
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
  const press = async (dollars: number): Promise<void> =>
    page.getByRole("button", { name: `Deposit $${dollars}`, exact: true }).click();
  async function deposit(dollars: number, notes: number, send = press) {
    await page.goto("/vault");
    const connect = page.getByRole("button", { name: "Connect wallet" });
    const amount = page.getByRole("textbox", { name: "Amount" });
    // Only the first time: a reload comes back to the same wallet.
    const ask = page.getByRole("button", { name: "Check my wallet's balance" });
    // The vault's page first reads the notes from the node, which takes seconds on the test network.
    await expect(connect.or(amount).or(ask)).toBeVisible({ timeout: 30_000 });
    if (await connect.isVisible()) {
      await connect.click();
      await page.getByRole("button", { name: "xBull" }).click();
    }
    // Private mode keeps the address off the screen.
    const connected = (await toggle(page).isChecked()) ? "Wallet" : shortOf(wallet);
    await expect(page.getByRole("button", { name: connected, exact: true })).toBeVisible();
    await showBalance(page, amount);
    await amount.fill(String(dollars));
    await amount.blur();
    await time(`deposit $${dollars}`, async () => {
      await send(dollars);
      await notesLeft(page, notes);
    });
  }

  // The first deposit makes the vault key.
  watch(page);
  await standInWallet(page, wallet);
  let words: string[] = [];
  await deposit(20, 2, async (dollars) => {
    words = await firstDeposit(page, dollars);
  });
  expect(words).toHaveLength(12);
  const phrase = words.join(" ");
  const keys = keysOf(phrase, NET, vaultId);
  const hiddenOf = (id: number) => accountOf(keys.accountSeed(id), NET, accountsId).address;
  const payerOf = (id: number) => Keypair.fromRawEd25519Seed(keys.feeSeed(id) as Buffer).publicKey();
  const [hidden, payer] = [hiddenOf(market), payerOf(market)];
  const of = (who: string) => exchange.account(who);
  const tickets = async (who: string) =>
    (await of(who)).positions.find((p) => p.marketId === market)?.yes ?? 0;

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

  // Two notes, and the second does not arrive: "Try again" moves only that one.
  await deposit(40, 5);
  await order(20);
  await expect(go()).toHaveText("Move $20.00 and buy 33 YES for $19.80");
  let spends = 0;
  await page.route(
    (url) => url.href.startsWith(relayerUrl),
    (route) => (kind(route.request()) === "spend" && ++spends === 2 ? route.abort() : route.fallback()),
  );
  await go().click();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible({ timeout: 90_000 });
  expect((await of(hidden)).balance).toBe((DOLLAR * 152n) / 10n);
  await page.getByRole("button", { name: "Try again" }).click();
  await bought(33);
  await page.unrouteAll();
  expect(spends).toBe(3);
  expect([await tickets(hidden), (await of(hidden)).balance]).toEqual([41, (DOLLAR * 54n) / 10n]);

  // Reload as soon as the relayer has sent the first of two notes.
  await order(20);
  const before = sentSpends();
  const taken = page.waitForResponse((r) => kind(r.request()) === "spend", {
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
  await again.getByRole("button", { name: "I already have a key" }).click();
  await again.getByRole("textbox", { name: "Or type its words" }).fill(phrase);
  await time("restore: find the notes", async () => {
    await again.getByRole("button", { name: "Open the vault" }).click();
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
  const teller = keySigner(maker, NET);
  if (!network.testnet) {
    await expect(() => exchange.answer(teller, market, "yes")).toPass({ timeout: 90_000 });
  }
  await expect(() => exchange.settle(teller, market)).toPass({ timeout: 600_000, intervals: [5000] });
  console.log(`resolved ${Math.round(Date.now() / 1000) - closesAt}s after closing`);
  await again.reload();
  await again.getByRole("button", { name: "Claim $74.00" }).click({ timeout: 90_000 });
  await again.getByRole("button", { name: "Withdraw $79.60" }).click({ timeout: 90_000 });
  await again.getByRole("textbox", { name: "Address" }).fill(payout.publicKey());
  await again.getByRole("button", { name: "Send $79.60" }).click();
  await expect
    .poll(async () => (await of(payout.publicKey())).wallet, { timeout: 60_000 })
    .toBe((DOLLAR * 796n) / 10n);

  // The last note comes out without a bet. The first address has no account, so the money waits for another.
  await again.goto("/vault");
  await again.getByRole("button", { name: "Take money out" }).click();
  await again.getByRole("textbox", { name: "Address" }).fill(Keypair.random().publicKey());
  await again.getByRole("button", { name: "Take out $10" }).click();
  await expect(again.getByText("That address cannot receive these dollars.")).toBeVisible({
    timeout: 90_000,
  });
  await again.goto("/portfolio");
  await expect(again.getByText("Taken out of the vault, not sent to an address yet.")).toBeVisible({
    timeout: 90_000,
  });
  await again.getByRole("button", { name: "Withdraw $10.00" }).click();
  await again.getByRole("textbox", { name: "Address" }).fill(payout.publicKey());
  await again.getByRole("button", { name: "Send $10.00" }).click();
  await expect
    .poll(async () => (await of(payout.publicKey())).wallet, { timeout: 60_000 })
    .toBe((DOLLAR * 896n) / 10n);
  await fresh.close();

  // Nothing the browser sent names the wallet together with a hidden account.
  const everyHidden = [EXIT, ...(await exchange.markets()).map(({ id }) => id)].flatMap((id) => [
    hiddenOf(id),
    payerOf(id),
  ]);
  for (const request of requests) {
    const parts = bytesOf(request);
    if (mentions(parts, wallet.publicKey())) {
      expect(everyHidden.filter((h) => mentions(parts, h))).toEqual([]);
    }
  }
  expect(requests.some((r) => mentions(bytesOf(r), hidden))).toBe(true);
  for (const line of said) for (const secret of [phrase, hidden, payer]) expect(line).not.toContain(secret);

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
  const relayed: Record<string, number> = {};
  const relayer = (await (await fetch(relayerUrl)).json()).address;
  for (const t of transactions) {
    const parts = bytesOf(t);
    const h = mentions(parts, hidden) || mentions(parts, payer);
    const w = mentions(parts, wallet.publicKey());
    expect(h && w).toBe(false);
    own.hidden += h ? 1 : 0;
    own.wallet += w ? 1 : 0;
    if (!h) continue;
    const outer = TransactionBuilder.fromXDR(t.envelopeXdr as string, NET);
    const bumped = "innerTransaction" in outer;
    // The relayer pays for all of them, and sends the notes and the new account itself.
    expect(bumped ? outer.feeSource : outer.source).toBe(relayer);
    const tx = bumped ? outer.innerTransaction : outer;
    expect(tx.source).toBe(bumped ? payer : relayer);
    if (!bumped) {
      if (t.status === "SUCCESS")
        relayed[tx.operations[0]?.type ?? ""] = (relayed[tx.operations[0]?.type ?? ""] ?? 0) + 1;
      continue;
    }
    // One account signs, and only the hidden account authorizes what happens in the market.
    const hint = Buffer.from(Keypair.fromPublicKey(payer).signatureHint()).toString("hex");
    expect(tx.signatures.map((s) => s.hint.toString())).toEqual([hint]);
    const [op] = tx.operations;
    if (op?.type !== "invokeHostFunction" || op.func.type !== "hostFunctionTypeInvokeContract") continue;
    const name = op.func.invokeContract.functionName.toString();
    const approvals = (op.auth ?? []).map(({ credentials }) =>
      credentials.type === "sorobanCredentialsAddress" || credentials.type === "sorobanCredentialsAddressV2"
        ? [Address.fromScAddress(credentials.value.address).toString(), credentials.value.signature.type]
        : credentials.type,
    );
    // Anybody may send the other two.
    expect(approvals).toEqual(["bid", "withdraw"].includes(name) ? [[hidden, "scvBytes"]] : []);
    if (t.status === "SUCCESS") sources[name] = (sources[name] ?? 0) + 1;
  }
  expect(sources).toEqual({ open: 1, bid: 3, claim: 1, withdraw: 1 });
  expect(relayed).toEqual({ beginSponsoringFutureReserves: 1, invokeHostFunction: 5 });
  expect((await server.getAccountEntry(payer)).balance.toString()).toBe("0");
  console.log(timed.join("\n"));
  console.log(
    `transactions read ${transactions.length}, naming the hidden account ${own.hidden}, the wallet ${own.wallet}, both 0; requests checked ${requests.length}`,
  );
  console.log("sent by the hidden account", JSON.stringify(sources));
});
