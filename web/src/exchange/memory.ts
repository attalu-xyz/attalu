/** `contracts/market` and `contracts/oracle` in memory: same matching, same money, same refusals. */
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
  type Target,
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
/** The oracle's numbers. */
const BOND = 20n * DOLLAR;
const ROUNDS = 5;
const SETTLE_AFTER = 300;
const bondOf = (round: number) => BOND << BigInt(round);

export interface MemoryOptions {
  admins?: string[];
  /** Seconds an answer has to stand. */
  window?: number;
  /** What the price oracles agree on; null without a price. */
  price?: (asset: string) => Usd | null;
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
interface Claim {
  answer: Side;
  deadline: number;
  bonds: string[];
  votes: Map<string, Side>;
}
interface State {
  markets: Map<number, Stored>;
  /** Insertion order is age. */
  orders: Map<number, Bid>;
  trades: Map<number, Trade[]>;
  balance: Map<string, Usd>;
  wallet: Map<string, Usd>;
  tickets: Map<string, Record<Side, number>>;
  lastOrder: number;
  targets: Map<number, Target>;
  claims: Map<number, Claim>;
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

/** Sets the result and shares the bonds among those who gave it, by what they put down. */
function finish(s: State, market: Stored, result: Side) {
  market.result = result;
  const claim = s.claims.get(market.id);
  if (!claim) return result;
  s.claims.delete(market.id);
  const last = claim.bonds.length - 1;
  const right = claim.bonds
    .map((who, round) => ({
      who,
      bond: bondOf(round),
      side: (last - round) % 2 ? other(claim.answer) : claim.answer,
    }))
    .filter((b) => b.side === result);
  const won = right.reduce((sum, b) => sum + b.bond, 0n);
  const all = bondOf(claim.bonds.length) - BOND;
  for (const { who, bond } of right) add(s.balance, who, (bond * all) / won);
  return result;
}

export function memoryExchange({
  admins = [],
  window = 3600,
  price = () => null,
  now = () => Math.floor(Date.now() / 1000),
  delay = async () => {},
}: MemoryOptions = {}): MemoryExchange {
  let state: State = {
    markets: new Map(),
    orders: new Map(),
    trades: new Map(),
    balance: new Map(),
    wallet: new Map(),
    tickets: new Map(),
    lastOrder: 0,
    targets: new Map(),
    claims: new Map(),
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

  const peopleFrom = (s: State, m: Stored) => m.closesAt + (s.targets.has(m.id) ? DAY : 0);
  const unsettled = (s: State, id: number) => {
    const market = find(s, id);
    check(market.result === null, "already-resolved");
    return market;
  };

  return {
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

    open: (who, { question, rules, source, closesAt, target }: NewMarket) =>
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
        if (target) s.targets.set(id, target);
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
    resolution: (id) =>
      read((s) => {
        const claim = s.claims.get(id);
        const round = claim?.bonds.length ?? 0;
        return {
          target: s.targets.get(id) ?? null,
          answer: claim
            ? { side: claim.answer, by: claim.bonds.at(-1) as string, deadline: claim.deadline }
            : null,
          bond: round < ROUNDS ? bondOf(round) : 0n,
          peopleFrom: peopleFrom(s, find(s, id)),
          window,
          admins: admins.map((address) => ({ address, vote: claim?.votes.get(address) ?? null })),
        };
      }),
    answer: (who, id, side) =>
      write(who, (s) => {
        const market = unsettled(s, id);
        const claim = s.claims.get(id);
        if (claim) {
          check(claim.bonds.length < ROUNDS && now() < claim.deadline, "too-late");
          check(side !== claim.answer, "bad-input");
        } else check(now() >= peopleFrom(s, market), "too-early");
        const bonds = claim?.bonds ?? [];
        const bond = bondOf(bonds.length);
        check((s.wallet.get(who.address) ?? 0n) >= bond, "not-enough-money");
        add(s.wallet, who.address, -bond);
        const next = {
          answer: side,
          deadline: now() + window,
          bonds: [...bonds, who.address],
          votes: new Map(),
        };
        s.claims.set(id, next);
      }),
    settle: (who, id) =>
      write(who, (s) => {
        const market = unsettled(s, id);
        const [claim, target] = [s.claims.get(id), s.targets.get(id)];
        if (claim) {
          check(claim.bonds.length < ROUNDS && now() >= claim.deadline, "too-early");
          return finish(s, market, claim.answer);
        }
        if (!target || now() < market.closesAt + SETTLE_AFTER) return refuse("too-early");
        return finish(s, market, (price(target.asset) ?? refuse("no-price")) >= target.price ? "yes" : "no");
      }),
    vote: (who, id, side) =>
      write(who, (s) => {
        check(admins.includes(who.address), "not-admin");
        const market = unsettled(s, id);
        const claim = s.claims.get(id);
        if (claim?.bonds.length !== ROUNDS) return refuse("too-early");
        claim.votes.set(who.address, side);
        if ([...claim.votes.values()].filter((v) => v === side).length === 2) finish(s, market, side);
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
