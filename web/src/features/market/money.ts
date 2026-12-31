/** Every figure a person sees before signing. Prices are whole cents, money is bigint units of 1e-7. */
import {
  type Account,
  type Book,
  CENT,
  DOLLAR,
  type Level,
  type Order,
  type Side,
  type Usd,
} from "../../exchange/exchange";
import { NOTE } from "../../vault/vault";

export const MAX_TICKETS = 1_000_000;
/** Cents between the shown price and the worst one paid, from which the ticket warns. */
const FAR = 5;

export type Action = Order["action"];
/** The side of the book an action meets: a buyer the asks, a seller the bids. */
export const facing = (book: Book, action: Action) => (action === "buy" ? book.asks : book.bids);

export interface Quote {
  qty: number;
  matched: number;
  waiting: number;
  /** For the matched tickets: paid when buying, received when selling. */
  now: Usd;
  /** The waiting tickets at the limit: paid or received only if somebody takes them. */
  later: Usd;
  /** Sent with the order: nothing is filled at a worse price. */
  limit: number;
  /** Cents per matched ticket, unrounded; null if nothing matches. */
  average: number | null;
  /** The shown price, and the worst one the matched part reaches. */
  best: number | null;
  worst: number | null;
  far: boolean;
}

const money = (price: number, qty: number) => BigInt(price * qty) * CENT;
/** Levels an order with this limit may fill; with none, all of them. */
const within = (levels: Level[], action: Action, limit: number | null) =>
  limit === null ? levels : levels.filter((l) => (action === "buy" ? l.price <= limit : l.price >= limit));

/** Null when there is no price to quote: an empty book and no price of one's own, or no tickets. */
export function quote(book: Book, action: Action, qty: number, own: number | null): Quote | null {
  const levels = within(facing(book, action), action, own);
  const best = facing(book, action)[0]?.price ?? null;
  let left = qty;
  let now = 0n;
  let cents = 0;
  let worst: number | null = null;
  for (const level of levels) {
    if (left <= 0) break;
    const n = Math.min(left, level.qty);
    left -= n;
    now += money(level.price, n);
    cents += level.price * n;
    worst = level.price;
  }
  const limit = own ?? worst;
  if (qty < 1 || limit === null) return null;
  const matched = qty - left;
  return {
    qty,
    matched,
    waiting: left,
    now,
    later: money(limit, left),
    limit,
    average: matched ? cents / matched : null,
    best,
    worst,
    far: worst !== null && best !== null && Math.abs(worst - best) >= FAR,
  };
}

/** The most whole tickets that `budget` buys, counting those left waiting at the limit. */
export function ticketsFor(book: Book, budget: Usd, own: number | null): number {
  const levels = within(book.asks, "buy", own);
  let left = budget;
  let tickets = 0;
  for (const level of levels) {
    const each = money(level.price, 1);
    const n = Math.min(level.qty, Number(left / each));
    tickets += n;
    left -= each * BigInt(n);
    if (n < level.qty) return tickets;
  }
  const limit = own ?? levels.at(-1)?.price;
  return limit === undefined ? 0 : Math.min(MAX_TICKETS, tickets + Number(left / money(limit, 1)));
}

/** What signing a buy takes at once: the whole order at its limit. Cheaper fills come straight back. */
export const setAside = (q: Quote): Usd => money(q.limit, q.qty);
export const payout = (tickets: number): Usd => BigInt(tickets) * DOLLAR;

export interface Funding {
  /** Fewest notes that cover the order; 0 when the account already does. */
  needed: number;
  /** Left in the hidden account after `count` notes and the order. */
  stays: (count: number) => Usd;
}
/** Derived from the balance alone, so a reload picks up where the money is. */
export function funding(balance: Usd, cost: Usd): Funding {
  const missing = cost > balance ? cost - balance : 0n;
  return {
    needed: Number((missing + NOTE - 1n) / NOTE),
    stays: (count) => balance + BigInt(count) * NOTE - cost,
  };
}

export interface Holdings {
  yes: number;
  no: number;
}
/** Tickets free to sell or merge, and the orders resting in one market. */
export function holdings(account: Account, marketId: number) {
  const position = account.positions.find((p) => p.marketId === marketId);
  return {
    tickets: { yes: position?.yes ?? 0, no: position?.no ?? 0 },
    orders: account.orders.filter((o) => o.marketId === marketId),
  };
}

/** What claiming gives after the result. Claiming first cancels orders, which hands back what they hold. */
export function claimable(account: Account, marketId: number, result: Side) {
  const { tickets, orders } = holdings(account, marketId);
  const offered = orders.filter((o) => o.action === "sell" && o.side === result);
  const winning = tickets[result] + offered.reduce((sum, o) => sum + o.qty, 0);
  const returned = orders
    .filter((o) => o.action === "buy")
    .reduce((sum, o) => sum + money(o.price, o.qty), 0n);
  return {
    winning,
    pays: payout(winning),
    returned,
    anything: tickets.yes + tickets.no + orders.length > 0,
  };
}

/** The same figure the list of markets shows: between the two sides' offers, or the only one. */
export function chance({ yes, no }: Record<Side, number | null>): number | null {
  if (yes !== null && no !== null) return (yes + 100 - no) / 2;
  if (yes !== null) return yes;
  return no === null ? null : 100 - no;
}
