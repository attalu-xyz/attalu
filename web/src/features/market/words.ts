/** What the buttons and toasts say. */
import type { Order, Side } from "../../exchange/exchange";
import { cents, dollars } from "../../ui/format";
import { NOTE } from "../../vault/vault";
import type { Quote } from "./money";

export const SIDE: Record<Side, string> = { yes: "YES", no: "NO" };
export const tickets = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "ticket" : "tickets"}`;
export const orderWords = (o: Order) => `${o.action === "buy" ? "Buy" : "Sell"} ${o.qty} ${SIDE[o.side]}`;

/** "Buy 20 YES for $12.40"; with nothing to match now, the order only waits. */
export function buttonWords(order: Order, q: Quote): string {
  if (!q.matched) return `Offer to ${order.action} ${order.qty} ${SIDE[order.side]} at ${cents(q.limit)}`;
  return `${orderWords(order)} for ${dollars(q.now + q.later)}`;
}

export function doneWords(order: Order, q: Quote): string {
  const did = order.action === "buy" ? "Bought" : "Sold";
  const side = SIDE[order.side];
  if (!q.waiting) return `${did} ${q.matched} ${side}`;
  if (!q.matched) return `Your order for ${q.waiting} ${side} is waiting in the book`;
  return `${did} ${q.matched} ${side}; ${q.waiting} more wait in the book`;
}

/** One button for both: "Move $10.00 and buy 20 YES for $12.40". */
export const moveAndWords = (notes: number, then: string) =>
  `Move ${dollars(BigInt(notes) * NOTE)} and ${then.charAt(0).toLowerCase()}${then.slice(1)}`;
