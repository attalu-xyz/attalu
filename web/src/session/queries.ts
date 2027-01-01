/** What screens read and write. They never handle a signer or look at the mode. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import type { NewMarket, Order, Side, Signer, Usd } from "../exchange/exchange";
import { EXIT, type FundStep } from "../vault/vault";
import { explain, NotReady } from "./refusals";
import { type Services, useServices } from "./services";
import type { Session } from "./session";
import { useSession } from "./useSession";

export function useMarkets() {
  const { exchange } = useServices();
  return useQuery({ queryKey: ["markets"], queryFn: () => exchange.markets() });
}
export function useMarket(id: number) {
  const { exchange } = useServices();
  return useQuery({ queryKey: ["market", id], queryFn: () => exchange.market(id) });
}
export function useBook(id: number, side: Side) {
  const { exchange } = useServices();
  return useQuery({ queryKey: ["book", id, side], queryFn: () => exchange.book(id, side) });
}
export function useTrades(id: number) {
  const { exchange } = useServices();
  return useQuery({ queryKey: ["trades", id], queryFn: () => exchange.trades(id) });
}

/** The account that bets in this market in the current mode; `data` is null if there is none yet. */
export function useAccount(marketId: number) {
  const { exchange } = useServices();
  const session = useSession();
  return useQuery({
    queryKey: ["account", session.mode, session.wallet?.address, marketId],
    queryFn: async () => {
      const signer = await session.signerFor(marketId);
      return signer ? exchange.account(signer.address, marketId) : null;
    },
  });
}

/**
 * For the portfolio: the wallet's account (`marketId` null) in public mode, the hidden accounts
 * that hold something in private mode. Pass `marketId` on to `withdraw`.
 */
export function useAccounts() {
  const { exchange } = useServices();
  const session = useSession();
  return useQuery({
    queryKey: ["accounts", session.mode, session.wallet?.address],
    queryFn: async () => {
      const all = await Promise.all(
        (await session.accounts()).map(async (a) => ({
          ...a,
          account: await exchange.account(a.address, a.marketId ?? undefined),
        })),
      );
      return all.filter(
        ({ marketId, account: a }) =>
          marketId === null || a.balance || a.wallet || a.positions.length || a.orders.length,
      );
    },
  });
}

/** Only the public count: no note of this browser is asked about, so any screen may show it. */
export function useCrowd() {
  const { vault } = useServices();
  return useQuery({ queryKey: ["vault", "crowd"], queryFn: () => vault.crowd() });
}

/** `enabled` false asks nothing: each read asks the RPC node about every unspent note. */
export function useVault(enabled = true) {
  const { vault, recovery } = useServices();
  return useQuery({
    queryKey: ["vault"],
    enabled,
    queryFn: async () => ({
      crowd: await vault.crowd(),
      notes: await vault.notes(),
      /** Whether a copy of the vault key was kept: no deposit before that. */
      saved: recovery.isSaved(),
      /** Address of the hidden account notes are taken out through: another key has another one. */
      exit: recovery.exists() ? (await vault.account(EXIT)).address : null,
    }),
  });
}

/**
 * Dollars in the connected wallet, which deposits are paid from; null without one. Only for the
 * deposit form: read beside a private bet, it would show the network whose bet that is. So in
 * private mode it is `held`, with no `data`, until `asked`.
 */
export function useWalletDollars(asked = false) {
  const { exchange } = useServices();
  const { mode, wallet } = useSession();
  const held = mode === "private" && wallet !== null;
  const enabled = !held || asked;
  const query = useQuery({
    queryKey: ["wallet", wallet?.address],
    queryFn: async () => (wallet ? (await exchange.account(wallet.address)).wallet : null),
    enabled,
  });
  return {
    held,
    // What public mode left in the cache is not the balance while held.
    data: enabled ? query.data : undefined,
    isError: enabled && query.isError,
    isFetching: query.isFetching,
    // `refetch` reads even a disabled query.
    refetch: async () => {
      if (enabled) await query.refetch();
    },
  };
}

export function useResolution(marketId: number) {
  const { exchange } = useServices();
  return useQuery({ queryKey: ["resolution", marketId], queryFn: () => exchange.resolution(marketId) });
}

function actions({ exchange, vault, recovery, testDollars }: Services, session: Session) {
  const wallet = (): Signer => {
    if (!session.wallet) throw new NotReady("Connect your wallet first.");
    return session.wallet;
  };
  /** For what the wallet itself signs, which next to a private bet would show whose that is. */
  const openly = () => {
    if (session.mode === "private") {
      throw new NotReady("Your wallet signs this, for all to see. Switch to public first.");
    }
    return wallet();
  };
  const signer = async (marketId: number): Promise<Signer> => {
    if (session.mode === "public") return wallet();
    const hidden = await session.signerFor(marketId);
    if (!hidden) throw new NotReady("Set up your vault first.");
    return hidden;
  };
  const saved = () => {
    if (!recovery.isSaved()) throw new NotReady("Keep a copy of your vault key first.");
  };

  return {
    connect: () => session.connect(),
    testDollars: async () => testDollars?.(wallet()),
    open: async (market: NewMarket) => exchange.open(openly(), market),
    place: async (marketId: number, order: Order) => exchange.place(await signer(marketId), marketId, order),
    cancel: async (marketId: number, orderId: number) => exchange.cancel(await signer(marketId), orderId),
    merge: async (marketId: number, qty: number) => exchange.merge(await signer(marketId), marketId, qty),
    claim: async (marketId: number) => exchange.claim(await signer(marketId), marketId),
    /**
     * `marketId` as `useAccounts` gives it. A hidden account needs an address to pay to: choosing
     * the wallet for the person would tie the two together for all to see.
     */
    withdraw: async (marketId: number | null, to?: string) => {
      if (marketId === null) {
        if (session.mode === "private") throw new NotReady("Pick the hidden account to withdraw from.");
        return exchange.withdraw(wallet(), wallet().address);
      }
      if (!to) throw new NotReady("Say which address should get the money.");
      // Nobody's wallet stands for this one, whatever the mode.
      const from = marketId === EXIT ? await vault.account(EXIT) : await signer(marketId);
      return exchange.withdraw(from, to);
    },
    answer: async (marketId: number, side: Side) => exchange.answer(openly(), marketId, side),
    settle: async (marketId: number) => exchange.settle(openly(), marketId),
    vote: async (marketId: number, side: Side) => exchange.vote(openly(), marketId, side),
    deposit: async (count: number) => {
      saved();
      await vault.deposit(wallet(), count);
    },
    /** `again` tries the request that just failed once more; see `Vault.fund`. */
    fund: async (
      marketId: number,
      count: number,
      onStep: (step: FundStep, note: number) => void,
      again = false,
      seen?: Usd,
    ) => {
      saved();
      await vault.fund(marketId, count, onStep, again, seen);
    },
    /** Makes the secret on first use. Show it only when asked, and keep it out of URLs, logs and titles. */
    revealPhrase: async () => recovery.phrase(),
    confirmSaved: async () => recovery.confirmSaved(),
    restore: async (phrase: string) => {
      try {
        recovery.restore(phrase);
      } catch {
        throw new NotReady("That is not a vault key. Check the spelling and the order of the words.");
      }
    },
  };
}

type Actions = ReturnType<typeof actions>;
export type Outcome<T> = { ok: true; value: T } | { ok: false; words: string };

/**
 * One write. `run` never rejects; `error` holds the words of the last failure. While one run is
 * going, another on the same hook is refused, so a double click cannot bet twice.
 */
export function useAction<K extends keyof Actions>(name: K) {
  const services = useServices();
  const session = useSession();
  const client = useQueryClient();
  const running = useRef(false);
  const mutation = useMutation({
    mutationFn: (args: Parameters<Actions[K]>) => {
      const action = actions(services, session)[name] as (
        ...a: Parameters<Actions[K]>
      ) => ReturnType<Actions[K]>;
      return action(...args) as Promise<Awaited<ReturnType<Actions[K]>>>;
    },
    // Any write can move prices, books and money, and a failed one may have done part of its work.
    onSettled: () => client.invalidateQueries(),
  });

  return {
    async run(...args: Parameters<Actions[K]>): Promise<Outcome<Awaited<ReturnType<Actions[K]>>>> {
      if (running.current) return { ok: false, words: "Still working on the last step." };
      running.current = true;
      try {
        return { ok: true, value: await mutation.mutateAsync(args) };
      } catch (error) {
        return { ok: false, words: explain(error) };
      } finally {
        running.current = false;
      }
    },
    busy: mutation.isPending,
    error: mutation.error ? explain(mutation.error) : null,
    reset: mutation.reset,
  };
}
