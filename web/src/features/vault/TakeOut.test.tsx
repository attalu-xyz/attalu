import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { DOLLAR, ExchangeError, type Signer } from "../../exchange/exchange";
import { type MemoryExchange, memoryExchange } from "../../exchange/memory";
import { SessionProvider } from "../../session/SessionProvider";
import { ServicesProvider } from "../../session/services";
import { Toaster } from "../../ui/Toaster/Toaster";
import { current, dismiss } from "../../ui/Toaster/toast";
import { localRecovery, type MemoryVault, memoryVault } from "../../vault/memory";
import { VaultScreen } from "./VaultScreen";

const me: Signer = { address: `GME${"A".repeat(53)}`, sign: async (xdr) => xdr };
const TO = `GOOD${"A".repeat(52)}`;
const user = userEvent.setup();
let exchange: MemoryExchange;
let vault: MemoryVault;

beforeEach(async () => {
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  localStorage.clear();
  exchange = memoryExchange({ admin: "GADMIN" });
  exchange.mint(me.address, 100n * DOLLAR);
  const recovery = localRecovery(localStorage);
  recovery.phrase();
  recovery.confirmSaved();
  vault = memoryVault({ exchange, recovery });
  await vault.deposit(me, 2);
  const rest = { demo: true, wallet: me, wallets: [], passphrase: "", testDollars: null };
  render(
    <ServicesProvider services={{ ...rest, exchange, vault, recovery }}>
      <SessionProvider mode="public">
        <VaultScreen />
        <Toaster />
      </SessionProvider>
    </ServicesProvider>,
    { wrapper: MemoryRouter },
  );
  await user.click(await screen.findByRole("button", { name: "Take money out" }));
  await user.type(screen.getByRole("textbox", { name: "Address" }), TO);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  for (const { id } of current()) dismiss(id);
});

test("a lost answer is not reported as a second payment", async () => {
  const real = exchange.withdraw;
  vi.spyOn(exchange, "withdraw").mockImplementationOnce(async (who, to) => {
    await real(who, to);
    throw new ExchangeError("offline");
  });
  await user.click(screen.getByRole("button", { name: "Take out $10" }));
  await user.click(await screen.findByRole("button", { name: "Try again" }));
  await screen.findByText(/An earlier try went through/);
  expect(screen.queryByText(/sent to/)).toBeNull();
  expect((await exchange.account(TO)).wallet).toBe(10n * DOLLAR);
});

test("a stopped run ends when the vault key is replaced", async () => {
  vault.failNext("proving");
  await user.click(screen.getByRole("button", { name: "Take out $10" }));
  await screen.findByRole("button", { name: "Try again" });
  const other = localRecovery(localStorage, "other").phrase();
  await user.click(screen.getByRole("button", { name: "Use another key" }));
  await user.type(screen.getByRole("textbox", { name: "Or type its words" }), other);
  await user.click(screen.getByRole("button", { name: "Replace the key" }));
  await vi.waitFor(() => expect(screen.queryByRole("button", { name: "Try again" })).toBeNull());
});
