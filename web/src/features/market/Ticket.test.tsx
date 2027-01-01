import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { DOLLAR, ExchangeError, type Signer } from "../../exchange/exchange";
import { type MemoryExchange, memoryExchange } from "../../exchange/memory";
import { SessionProvider } from "../../session/SessionProvider";
import { type Services, ServicesProvider } from "../../session/services";
import type { Mode } from "../../session/session";
import { Toaster } from "../../ui/Toaster/Toaster";
import { current, dismiss } from "../../ui/Toaster/toast";
import { localRecovery, type MemoryVault, memoryVault } from "../../vault/memory";
import { useDraft } from "./draft";
import { Ticket } from "./Ticket";
import { useBet } from "./useBet";

const me: Signer = { address: "GME", sign: async (xdr) => xdr };
let exchange: MemoryExchange;
let vault: MemoryVault;
let services: Services;

/** The ticket of market 1 as the market screen shows it. */
function Market() {
  const [draft, change] = useDraft(1, null);
  const bet = useBet(1, () => {});
  return <Ticket marketId={1} draft={draft} change={change} bet={bet} />;
}
const app = (mode: Mode, shown = true) => (
  <ServicesProvider services={services}>
    <SessionProvider mode={mode}>
      <MemoryRouter>{shown && <Market />}</MemoryRouter>
      <Toaster />
    </SessionProvider>
  </ServicesProvider>
);

beforeEach(async () => {
  localStorage.clear();
  // 20 YES at 50¢, to wait in the book.
  sessionStorage.setItem("ticket:1", JSON.stringify({ unit: "tickets", tickets: 20, own: 50 }));
  exchange = memoryExchange({ admin: "GADMIN" });
  exchange.mint(me.address, 100n * DOLLAR);
  const recovery = localRecovery(localStorage);
  vault = memoryVault({ exchange, recovery });
  services = {
    demo: true,
    exchange,
    vault,
    recovery,
    wallet: me,
    passphrase: "",
    wallets: [],
    testDollars: null,
  };
  await exchange.open(me, {
    question: "Will it rain?",
    rules: "YES if the station reports any rain.",
    source: "weather.example",
    closesAt: Math.floor(Date.now() / 1000) + 3600,
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  for (const { id } of current()) dismiss(id);
});

test("a public bet does not ask the network about the vault's notes", async () => {
  const notes = vi.spyOn(vault, "notes");
  render(app("public"));
  await screen.findByRole("button", { name: /Offer to buy/ });
  expect(notes).not.toHaveBeenCalled();
});

/** `exchange.place` waits for `release`, then does its work or fails with `failure`. */
function holdPlace(failure?: Error) {
  let release = () => {};
  const held = new Promise<void>((go) => (release = go));
  const real = exchange.place;
  const place = vi.spyOn(exchange, "place").mockImplementation(async (...args) => {
    await held;
    if (failure) throw failure;
    return real(...args);
  });
  return { place, release };
}

test("a bet goes on while its screen is closed, and cannot be sent twice", async () => {
  const { place, release } = holdPlace();
  const { rerender } = render(app("public"));
  (await screen.findByRole("button", { name: "Offer to buy 20 YES at 50¢" })).click();
  rerender(app("public", false));
  rerender(app("public"));
  expect(await screen.findByText("Buy 20 YES at 50¢")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Offer to buy/ })).toBeNull();
  release();
  await screen.findByText("Your order for 20 YES is waiting in the book");
  expect(place).toHaveBeenCalledTimes(1);
});

test("a bet that fails while its screen is closed says so on return", async () => {
  const { release } = holdPlace(new ExchangeError("price-full"));
  const { rerender } = render(app("public"));
  (await screen.findByRole("button", { name: "Offer to buy 20 YES at 50¢" })).click();
  rerender(app("public", false));
  release();
  await vi.waitFor(() => expect(exchange.place).toHaveBeenCalled());
  await new Promise((done) => setTimeout(done, 10));
  rerender(app("public"));
  expect(await screen.findByText(/No more orders fit at this price/)).toBeTruthy();
});

test("says how many tickets were bought when the rest was given back", async () => {
  const them: Signer = { address: "GTHEM", sign: async (xdr) => xdr };
  exchange.mint(them.address, 100n * DOLLAR);
  for (let i = 0; i < 11; i++)
    await exchange.place(them, 1, { action: "buy", side: "no", price: 50, qty: 1 });
  render(app("public"));
  (await screen.findByRole("button", { name: "Buy 20 YES for $10.00" })).click();
  await screen.findByText(
    "Bought 10 YES. The other 10 tickets were not bought, as one order meets at most 10 waiting orders. Their money is in your balance.",
  );
});
