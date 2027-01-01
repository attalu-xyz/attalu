/** What a person's accounts hold and are owed, worked out from the accounts and the markets. */
import {
  type Account,
  CENT,
  DOLLAR,
  type Market,
  type RestingOrder,
  type Side,
  type Usd,
} from "../../exchange/exchange";

/** As `useAccounts` gives it: `marketId` is null for the wallet, else the hidden account's market. */
export interface Entry {
  address: string;
  marketId: number | null;
  account: Account;
}

export type Waiting =
  | { kind: "claim"; marketId: number; question: string; result: Side; amount: Usd }
  | { kind: "withdraw"; marketId: number | null; question: string | null; amount: Usd };

export interface Line {
  side: Side;
  qty: number;
  /** Cents the best buyer offers; null when nobody does. */
  bid: number | null;
  paysIfRight: Usd;
}

export interface Holding {
  market: Market;
  /** The hidden account's address; null for the wallet. */
  hidden: string | null;
  lines: Line[];
  orders: RestingOrder[];
  /** Dollars on a hidden account's own address. The wallet's own dollars are not listed here. */
  onAddress: Usd;
}

/** What `claim` leaves in the balance: winning tickets, also offered ones, and cash held by buy orders. */
function claimable(result: Side, held: number, orders: RestingOrder[]): Usd {
  let amount = BigInt(held) * DOLLAR;
  for (const o of orders) {
    if (o.action === "buy") amount += BigInt(o.price * o.qty) * CENT;
    else if (o.side === result) amount += BigInt(o.qty) * DOLLAR;
  }
  return amount;
}

export function portfolio(entries: Entry[], markets: Market[]) {
  const waiting: Waiting[] = [];
  const holdings: Holding[] = [];
  const byId = new Map(markets.map((m) => [m.id, m]));
  for (const { address, marketId, account } of entries) {
    const hidden = marketId === null ? null : address;
    if (account.balance > 0n) {
      const question = marketId === null ? null : (byId.get(marketId)?.question ?? null);
      waiting.push({ kind: "withdraw", marketId, question, amount: account.balance });
    }
    const onAddress = hidden ? account.wallet : 0n;
    const ids = new Set([...account.positions, ...account.orders].map((x) => x.marketId));
    if (marketId !== null && onAddress > 0n) ids.add(marketId);
    for (const id of ids) {
      const market = byId.get(id);
      if (!market) continue;
      const position = account.positions.find((p) => p.marketId === id);
      const orders = account.orders.filter((o) => o.marketId === id);
      const { result, question, bestBid } = market;
      if (result) {
        const amount = claimable(result, position?.[result] ?? 0, orders);
        if (amount > 0n) {
          waiting.push({ kind: "claim", marketId: id, question, result, amount });
          continue;
        }
      }
      const lines = (["yes", "no"] as const).flatMap((side): Line[] => {
        const qty = position?.[side] ?? 0;
        if (!qty) return [];
        const bid = result ? null : bestBid[side];
        const paysIfRight = result && result !== side ? 0n : BigInt(qty) * DOLLAR;
        return [{ side, qty, bid, paysIfRight }];
      });
      holdings.push({ market, hidden, lines, orders, onAddress });
    }
  }
  // Winnings before leftovers.
  waiting.sort((a, b) => Number(a.kind === "withdraw") - Number(b.kind === "withdraw"));
  holdings.sort((a, b) => b.market.id - a.market.id);
  return { waiting, holdings };
}

/** The three figures at the top of the portfolio. */
export function figures(entries: Entry[], { waiting, holdings }: ReturnType<typeof portfolio>) {
  let wallet = 0n;
  let balance = 0n;
  for (const { account } of entries) {
    wallet += account.wallet;
    balance += account.balance;
  }
  // At the best offer for each side; tickets offered for sale are still held.
  let cents = 0;
  for (const { market, lines, orders } of holdings) {
    for (const line of lines) cents += line.qty * (line.bid ?? 0);
    if (market.result) continue;
    for (const o of orders) if (o.action === "sell") cents += o.qty * (market.bestBid[o.side] ?? 0);
  }
  const claim = waiting.reduce((sum, w) => (w.kind === "claim" ? sum + w.amount : sum), 0n);
  return { wallet, balance, tickets: BigInt(cents) * CENT, claim };
}
