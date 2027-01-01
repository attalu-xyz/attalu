/** What the list says about a market, worked out from what the exchange reports. */
import { isOpen, type Market } from "../../exchange/exchange";

export const SHOWS = ["open", "waiting", "resolved"] as const;
export type Show = (typeof SHOWS)[number];

export const showOf = (value: string | null): Show => SHOWS.find((s) => s === value) ?? "open";

export function statusOf(market: Market, now: number): Show {
  if (market.result !== null) return "resolved";
  return isOpen(market, now) ? "open" : "waiting";
}

// So that "ha noi" finds "Hà Nội".
const plain = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replaceAll("đ", "d");

export const search = (markets: Market[], words: string) => {
  const wanted = plain(words.trim());
  return markets.filter((m) => plain(m.question).includes(wanted));
};
