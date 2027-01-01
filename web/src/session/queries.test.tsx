import { useQueryClient } from "@tanstack/react-query";
import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DOLLAR, type Signer } from "../exchange/exchange";
import { memoryExchange } from "../exchange/memory";
import { localRecovery, memoryVault } from "../vault/memory";
import { EXIT } from "../vault/vault";
import { useAccount, useAccounts, useAction, useIsAdmin, useVault, useWalletDollars } from "./queries";
import { SessionProvider } from "./SessionProvider";
import { type Services, ServicesProvider } from "./services";
import type { Mode } from "./session";
import { useSession } from "./useSession";

const me: Signer = { address: "GME", sign: async (xdr) => xdr };
let services: Services;
let mode: Mode;

const wrapper = ({ children }: { children: ReactNode }) => (
  <ServicesProvider services={services}>
    <SessionProvider mode={mode}>{children}</SessionProvider>
  </ServicesProvider>
);
const order = { action: "buy", side: "yes", price: 50, qty: 4 } as const;

beforeEach(async () => {
  localStorage.clear();
  mode = "public";
  const exchange = memoryExchange({ admin: "GADMIN" });
  exchange.mint(me.address, 100n * DOLLAR);
  const recovery = localRecovery(localStorage);
  const vault = memoryVault({ exchange, recovery });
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
afterEach(cleanup);

const app = () =>
  renderHook(
    () => ({
      session: useSession(),
      account: useAccount(1),
      accounts: useAccounts(),
      vault: useVault(),
      dollars: useWalletDollars(),
      admin: useIsAdmin(),
      place: useAction("place"),
      open: useAction("open"),
      deposit: useAction("deposit"),
      fund: useAction("fund"),
      withdraw: useAction("withdraw"),
      confirm: useAction("confirmSaved"),
      restore: useAction("restore"),
      connect: useAction("connect"),
    }),
    { wrapper },
  );

describe("session and hooks", () => {
  it("signs with the wallet in public mode and shows the change", async () => {
    const { result } = app();
    await waitFor(() => expect(result.current.account.data?.orders).toEqual([]));
    await act(() => result.current.place.run(1, order));
    await waitFor(() => expect(result.current.account.data?.orders).toHaveLength(1));
    expect(result.current.accounts.data).toMatchObject([{ address: "GME", marketId: null }]);
    expect([result.current.admin, result.current.dollars.data]).toEqual([false, 98n * DOLLAR]);
  });

  it("gives refusals in words and keeps the last one", async () => {
    const { result } = app();
    const outcome = await act(() => result.current.place.run(1, { ...order, qty: 1000 }));
    const words = "Not enough money for this. Lower the amount or add money first.";
    expect(outcome).toEqual({ ok: false, words });
    await waitFor(() => expect(result.current.place.error).toBe(words));
  });

  it("refuses a second run while the first is going", async () => {
    const { result } = app();
    const [first, second] = await act(() =>
      Promise.all([result.current.place.run(1, order), result.current.place.run(1, order)]),
    );
    expect([first?.ok, second?.ok]).toEqual([true, false]);
    expect((await services.exchange.account("GME")).orders).toHaveLength(1);
  });

  it("asks to connect after disconnecting, and connects again", async () => {
    const { result } = app();
    act(() => result.current.session.disconnect());
    expect(await act(() => result.current.place.run(1, order))).toEqual({
      ok: false,
      words: "Connect your wallet first.",
    });
    await act(() => result.current.connect.run());
    expect(result.current.session.wallet).toBe(me);
  });

  it("bets from the hidden account in private mode, never the wallet", async () => {
    mode = "private";
    const { result } = app();
    await waitFor(() => expect(result.current.account.data).toBeNull());
    expect(await result.current.session.signerFor(1)).toBeNull();
    expect(services.recovery.exists()).toBe(false);
    expect(await act(() => result.current.place.run(1, order))).toMatchObject({
      words: "Set up your vault first.",
    });
    expect((await act(() => result.current.open.run({} as never))).ok).toBe(false);
    expect((await act(() => result.current.withdraw.run(null))).ok).toBe(false);
    expect(await act(() => result.current.deposit.run(1))).toMatchObject({
      words: "Keep a copy of your vault key first.",
    });

    services.recovery.phrase();
    await act(() => result.current.confirm.run());
    await act(() => result.current.deposit.run(2));
    await act(() => result.current.fund.run(1, 1, () => {}));
    await act(() => result.current.place.run(1, order));
    await waitFor(() => expect(result.current.accounts.data).toHaveLength(1));
    const hidden = (await services.vault.account(1)).address;
    expect(result.current.accounts.data?.[0]).toMatchObject({ address: hidden, marketId: 1 });
    expect(result.current.account.data?.orders).toHaveLength(1);
    expect((await services.exchange.account("GME")).orders).toEqual([]);
    expect((await act(() => result.current.withdraw.run(1))).ok).toBe(false);
    expect(await act(() => result.current.withdraw.run(1, "GFRESH"))).toEqual({
      ok: true,
      value: 8n * DOLLAR,
    });
    expect((await services.exchange.account("GFRESH")).wallet).toBe(8n * DOLLAR);
  });

  it("takes notes out without a bet, also in public mode, and lists what was not sent on", async () => {
    services.recovery.phrase();
    const { result, rerender } = app();
    await act(() => result.current.confirm.run());
    await act(() => result.current.deposit.run(3));
    await act(() => result.current.fund.run(EXIT, 2, () => {}));
    expect((await act(() => result.current.withdraw.run(EXIT))).ok).toBe(false);
    // The page was left between the two steps: the private portfolio has the money.
    expect(result.current.accounts.data).toMatchObject([{ address: "GME" }]);
    mode = "private";
    rerender();
    await waitFor(() =>
      expect(result.current.accounts.data).toMatchObject([
        { marketId: EXIT, account: { balance: 20n * DOLLAR } },
      ]),
    );
    mode = "public";
    rerender();
    expect(await act(() => result.current.withdraw.run(EXIT, "GFRESH"))).toEqual({
      ok: true,
      value: 20n * DOLLAR,
    });
    expect(await services.vault.notes()).toBe(1);
  });

  it("reads the wallet's balance in private mode only when asked", async () => {
    mode = "private";
    const account = vi.spyOn(services.exchange, "account");
    const hook = renderHook(
      (asked: boolean) => ({ dollars: useWalletDollars(asked), client: useQueryClient() }),
      { wrapper, initialProps: false },
    );
    await act(async () => {
      await hook.result.current.client.invalidateQueries();
      await hook.result.current.dollars.refetch();
    });
    expect(account).not.toHaveBeenCalled();
    hook.rerender(true);
    await waitFor(() => expect(hook.result.current.dollars.data).toBe(100n * DOLLAR));
    expect(account).toHaveBeenCalledWith("GME");

    // What was read is not shown once held again.
    hook.rerender(false);
    expect(hook.result.current.dollars.data).toBeUndefined();
  });

  it("explains a wrong vault key", async () => {
    const { result } = app();
    expect(await act(() => result.current.restore.run("no such words"))).toMatchObject({
      words: "That is not a vault key. Check the spelling and the order of the words.",
    });
  });

  it("lets people pick a wallet, comes back to it, and forgets it on disconnect", async () => {
    // jsdom has no modal dialogs.
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function () {
      this.open = false;
    };
    const wallet = { name: "Mine", about: "", sign: async (xdr: string) => xdr };
    const connect = vi.fn().mockRejectedValueOnce(new Error("crashed")).mockResolvedValue("GMINE");
    services = { ...services, demo: false, wallet: null, wallets: [{ ...wallet, id: "mine", connect }] };
    const first = app();
    expect(first.result.current.session.wallet).toBeNull();
    let ended: unknown;
    act(() => void first.result.current.connect.run().then((r) => (ended = r)));
    const mine = await screen.findByRole("button", { name: /Mine/ });
    await act(async () => mine.click());
    expect(screen.getByText("Something went wrong. Try again.")).toBeTruthy();
    expect(ended).toBeUndefined();
    await act(async () => mine.click());
    expect([first.result.current.session.wallet?.address, ended]).toMatchObject(["GMINE", { ok: true }]);
    first.unmount();

    const second = app();
    expect(second.result.current.session.wallet?.address).toBe("GMINE");
    act(() => second.result.current.session.disconnect());
    second.unmount();
    expect(app().result.current.session.wallet).toBeNull();
  });

  it("says so when no network is configured", async () => {
    // Whatever `.env.local` on this machine says.
    vi.stubEnv("VITE_RPC_URL", "");
    render(<ServicesProvider>app</ServicesProvider>);
    expect((await screen.findByRole("alert")).textContent).toContain("not configured");
  });
});
