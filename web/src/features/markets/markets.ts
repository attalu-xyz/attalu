/** What the list says about a market, worked out from what the exchange reports. */
import { type Market, other, type Side } from "../../exchange/exchange";

export const SHOWS = ["open", "waiting", "resolved"] as const;
export type Show = (typeof SHOWS)[number];

export const showOf = (value: string | null): Show => SHOWS.find((s) => s === value) ?? "open";

/** `now` in Unix seconds. From the closing time on a market takes no new bets. */
export function statusOf(market: Market, now: number): Show {
  if (market.result !== null) return "resolved";
  return now >= market.closesAt ? "waiting" : "open";
}

/** Cents to buy one ticket of `side` now: the rest of the dollar over the other side's best bid. */
export function buyPrice(bestBid: Market["bestBid"], side: Side): number | null {
  const against = bestBid[other(side)];
  return against === null ? null : 100 - against;
}

/** Chance of YES from the prices somebody offers: the middle of the two, or the only one. */
export function chance({ yes, no }: Market["bestBid"]): number | null {
  if (yes !== null && no !== null) return (yes + 100 - no) / 2;
  if (yes !== null) return yes;
  return no === null ? null : 100 - no;
}

// So that "ha noi" finds "Hà Nội".
const plain = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replaceAll("đ", "d");

export const search = (markets: Market[], words: string) => {
  const wanted = plain(words.trim());
  return markets.filter((m) => plain(m.question).includes(wanted));
};
