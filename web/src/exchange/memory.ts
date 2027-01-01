/** `contracts/market` in memory: same matching, same money, same refusals. */
import {
  type Account,
  type Book,
  CENT,
  DOLLAR,
  type Exchange,
  ExchangeError,
  type Level,
  type Market,
  type NewMarket,
  type Order,
  other,
  type Placed,
  type Refusal,
  type Side,
  type Signer,
  type Trade,
  type Usd,
} from "./exchange";

const DAY = 86_400;
/** Orders one bid may meet. */
const FILLS = 10;
/** Resting orders one price holds per kind, and one person holds per market. */
const LEVEL = 50;
const MINE = 50;
const MAX_QTY = 1_000_000;

export interface MemoryOptions {
  admin: string;
  /** Unix seconds. */
  now?: () => number;
  /** Awaited before every call answers. */
  delay?: () => Promise<void>;
}

/** What the memory vault and the demo need and the chain does through its own transactions. */
export interface MemoryExchange extends Exchange {
  /** Puts test money in a wallet. */
  mint(address: string, amount: Usd): void;
  /** Moves money from a wallet into the vault. */
  payVault(from: Signer, amount: Usd): Promise<void>;
  /** The vault's money, into a balance here. */
  vaultPays(to: string, amount: Usd): Promise<void>;
}

/** As the contract keeps it: every order is a bid for `side`, paid in cash or with the other side's tickets. */
interface Bid {
  owner: string;
  marketId: number;
  side: Side;
  price: number;
  qty: number;
  byTicket: boolean;
}
type Stored = Omit<Market, "bestBid">;
interface State {
  markets: Map<number, Stored>;
  /** Insertion order is age. */
  orders: Map<number, Bid>;
  trades: Map<number, Trade[]>;
  balance: Map<string, Usd>;
  wallet: Map<string, Usd>;
  tickets: Map<string, Record<Side, number>>;
  lastOrder: number;
}

const refuse = (refusal: Refusal): never => {
  throw new ExchangeError(refusal);
};
const check = (ok: boolean, refusal: Refusal) => {
  if (!ok) refuse(refusal);
};
const whole = (n: number, max: number) => Number.isInteger(n) && n >= 1 && n <= max;
const bytes = (text: string, min: number, max: number) => {
  const length = new TextEncoder().encode(text).length;
  return length >= min && length <= max;
};
const add = (map: Map<string, Usd>, who: string, amount: Usd) => map.set(who, (map.get(who) ?? 0n) + amount);

const find = (s: State, id: number) => s.markets.get(id) ?? refuse("not-found");
const holding = (s: State, id: number, who: string) => s.tickets.get(`${id} ${who}`) ?? { yes: 0, no: 0 };
/** Adds `n` tickets, or takes them if negative. */
function give(s: State, id: number, who: string, side: Side, n: number) {
  const t = { ...holding(s, id, who) };
  t[side] += n;
  check(t[side] >= 0, "not-enough-tickets");
  s.tickets.set(`${id} ${who}`, t);
}
/** Takes from the balance first, the rest from the wallet. */
function charge(s: State, who: string, amount: Usd) {
  const balance = s.balance.get(who) ?? 0n;
  const here = balance < amount ? balance : amount;
  check((s.wallet.get(who) ?? 0n) >= amount - here, "not-enough-money");
  add(s.balance, who, -here);
  add(s.wallet, who, here - amount);
}
/** One party of a trade: a cash bid gets its ticket, a ticket bid its cash. */
function fill(s: State, bid: Omit<Bid, "qty">, qty: number) {
  if (bid.byTicket) add(s.balance, bid.owner, BigInt((100 - bid.price) * qty) * CENT);
  else give(s, bid.marketId, bid.owner, bid.side, qty);
}

function place(s: State, who: string, marketId: number, order: Order, now: number): Placed {
  const market = find(s, marketId);
  check(market.result === null, "already-resolved");
  check(whole(order.price, 99) && whole(order.qty, MAX_QTY), "bad-input");
  const byTicket = order.action === "sell";
  const side = byTicket ? other(order.side) : order.side;
  const price = byTicket ? 100 - order.price : order.price;
  if (byTicket) give(s, marketId, who, order.side, -order.qty);
  else charge(s, who, BigInt(price * order.qty) * CENT);

  // From the closing time on no new pairs are made, so cash passes resting cash by.
  const meetsCash = byTicket || now < market.closesAt;
  const best = () => {
    let found: [number, Bid] | undefined;
    for (const entry of s.orders) {
      const o = entry[1];
      if (o.marketId !== marketId || o.side === side || (!meetsCash && !o.byTicket)) continue;
      if (o.price + price >= 100 && (!found || o.price > found[1].price)) found = entry;
    }
    return found;
  };
  let left = order.qty;
  for (let fills = 0; left > 0 && fills < FILLS; fills++) {
    const met = best();
    if (!met) break;
    const [id, resting] = met;
    const n = Math.min(resting.qty, left);
    // The resting order gets its price, the new one the rest of the dollar.
    const paid = 100 - resting.price;
    fill(s, resting, n);
    fill(s, { owner: who, marketId, side, price: paid, byTicket }, n);
    if (!byTicket) add(s.balance, who, BigInt((price - paid) * n) * CENT);
    if (byTicket === resting.byTicket) market.pairs += byTicket ? -n : n;
    left -= n;
    resting.qty -= n;
    if (resting.qty === 0) s.orders.delete(id);
    const trades = s.trades.get(marketId) ?? [];
    trades.push({ at: now, yesPrice: side === "yes" ? paid : resting.price, qty: n });
    s.trades.set(marketId, trades);
  }
  if (left === 0) return { order: null, unfilled: 0 };
  // It would meet more: give the rest back.
  if (best()) {
    if (byTicket) give(s, marketId, who, order.side, left);
    else add(s.balance, who, BigInt(price * left) * CENT);
    return { order: null, unfilled: left };
  }
  const resting = [...s.orders.values()].filter((o) => o.marketId === marketId);
  const level = resting.filter((o) => o.side === side && o.price === price && o.byTicket === byTicket);
  check(level.length < LEVEL, "price-full");
  check(resting.filter((o) => o.owner === who).length < MINE, "too-many-orders");
  s.orders.set(++s.lastOrder, { owner: who, marketId, side, price, qty: left, byTicket });
  return { order: s.lastOrder, unfilled: 0 };
}

/** Takes an order out of the book and gives back what it held. */
function unrest(s: State, id: number, o: Bid) {
  s.orders.delete(id);
  if (o.byTicket) give(s, o.marketId, o.owner, other(o.side), o.qty);
  else add(s.balance, o.owner, BigInt(o.price * o.qty) * CENT);
}

/** Best price first. */
function levels(orders: Bid[], price: (bid: Bid) => number, best: 1 | -1): Level[] {
  const total = new Map<number, number>();
  for (const o of orders) total.set(price(o), (total.get(price(o)) ?? 0) + o.qty);
  return [...total].map(([price, qty]) => ({ price, qty })).sort((a, b) => best * (a.price - b.price));
}

export function memoryExchange({
  admin,
  now = () => Math.floor(Date.now() / 1000),
  delay = async () => {},
}: MemoryOptions): MemoryExchange {
  let state: State = {
    markets: new Map(),
    orders: new Map(),
    trades: new Map(),
    balance: new Map(),
    wallet: new Map(),
    tickets: new Map(),
    lastOrder: 0,
  };

  async function read<T>(get: (s: State) => T): Promise<T> {
    await delay();
    return get(state);
  }
  /** Like a transaction: signed, then all of it happens or none of it. */
  async function write<T>(who: Signer | null, change: (s: State) => T): Promise<T> {
    await delay();
    await who?.sign("").catch((cause) => {
      throw cause instanceof ExchangeError ? cause : new ExchangeError("declined", { cause });
    });
    const next = structuredClone(state);
    const result = change(next);
    state = next;
    return result;
  }
  const view = (s: State, m: Stored): Market => {
    const best = (side: Side) => {
      const prices = [...s.orders.values()].filter((o) => o.marketId === m.id && o.side === side);
      return prices.length ? Math.max(...prices.map((o) => o.price)) : null;
    };
    return { ...m, bestBid: { yes: best("yes"), no: best("no") } };
  };

  return {
    admin: () => read(() => admin),
    markets: () => read((s) => [...s.markets.values()].reverse().map((m) => view(s, m))),
    market: (id) => read((s) => view(s, find(s, id))),
    book: (id, side) =>
      read((s): Book => {
        const closed = now() >= find(s, id).closesAt;
        const here = [...s.orders.values()].filter((o) => o.marketId === id);
        const bids = here.filter((o) => o.side === side);
        // A buyer can no longer meet the other side's cash once the market has closed.
        const asks = here.filter((o) => o.side !== side && (o.byTicket || !closed));
        return { bids: levels(bids, (o) => o.price, -1), asks: levels(asks, (o) => 100 - o.price, 1) };
      }),
    trades: (id) =>
      read((s) => {
        find(s, id);
        return (s.trades.get(id) ?? []).map((t) => ({ ...t }));
      }),
    account: (address, only) =>
      read(
        (s): Account => ({
          balance: s.balance.get(address) ?? 0n,
          wallet: s.wallet.get(address) ?? 0n,
          positions: [...s.markets.keys()]
            .map((marketId) => ({ marketId, ...holding(s, marketId, address) }))
            .filter((p) => (p.yes > 0 || p.no > 0) && (only === undefined || p.marketId === only)),
          orders: [...s.orders]
            .filter(([, o]) => o.owner === address && (only === undefined || o.marketId === only))
            .map(([id, o]) => ({
              id,
              marketId: o.marketId,
              qty: o.qty,
              ...(o.byTicket
                ? { action: "sell" as const, side: other(o.side), price: 100 - o.price }
                : { action: "buy" as const, side: o.side, price: o.price }),
            })),
        }),
      ),

    open: (who, { question, rules, source, closesAt }: NewMarket) =>
      write(who, (s) => {
        const sized = bytes(question, 8, 200) && bytes(rules, 20, 2000) && bytes(source, 4, 200);
        const timed = Number.isInteger(closesAt) && closesAt > now() && closesAt - now() <= 366 * DAY;
        check(sized && timed, "bad-input");
        const id = s.markets.size + 1;
        const market = {
          id,
          creator: who.address,
          question,
          rules,
          source,
          closesAt,
          result: null,
          pairs: 0,
        };
        s.markets.set(id, market);
        return id;
      }),
    place: (who, marketId, order) => write(who, (s) => place(s, who.address, marketId, order, now())),
    cancel: (who, orderId) =>
      write(who, (s) => {
        const o = s.orders.get(orderId) ?? refuse("not-found");
        // Once a market is settled anyone may hand an order's money back.
        check(find(s, o.marketId).result !== null || o.owner === who.address, "declined");
        unrest(s, orderId, o);
      }),
    merge: (who, marketId, qty) =>
      write(who, (s) => {
        check(Number.isInteger(qty) && qty > 0, "bad-input");
        const market = find(s, marketId);
        give(s, marketId, who.address, "yes", -qty);
        give(s, marketId, who.address, "no", -qty);
        market.pairs -= qty;
        add(s.balance, who.address, BigInt(qty) * DOLLAR);
      }),
    claim: (who, marketId) =>
      write(who, (s) => {
        const win = find(s, marketId).result ?? refuse("too-early");
        for (const [id, o] of s.orders) {
          if (o.marketId === marketId && o.owner === who.address) unrest(s, id, o);
        }
        const pay = BigInt(holding(s, marketId, who.address)[win]) * DOLLAR;
        s.tickets.delete(`${marketId} ${who.address}`);
        add(s.balance, who.address, pay);
        return pay;
      }),
    withdraw: (who, to) =>
      write(who, (s) => {
        const amount = s.balance.get(who.address) ?? 0n;
        s.balance.delete(who.address);
        add(s.wallet, to, amount);
        return amount;
      }),
    resolve: (who, marketId, result) =>
      write(who, (s) => {
        check(who.address === admin, "not-admin");
        const market = find(s, marketId);
        check(market.result === null, "already-resolved");
        check(now() >= market.closesAt, "too-early");
        market.result = result;
      }),

    mint: (address, amount) => void add(state.wallet, address, amount),
    payVault: (from, amount) =>
      write(from, (s) => {
        check((s.wallet.get(from.address) ?? 0n) >= amount, "not-enough-money");
        add(s.wallet, from.address, -amount);
      }),
    vaultPays: (to, amount) => write(null, (s) => void add(s.balance, to, amount)),
  };
}
