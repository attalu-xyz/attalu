/** What the buttons and toasts say. */
import type { Order, Side, Target } from "../../exchange/exchange";
import { assetPrice, cents, dollars } from "../../ui/format";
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

/** "Bought 10 YES. The other 2 tickets were not bought, …": the rest of the order was given back. */
export function partWords(order: Order, unfilled: number): string {
  const [did, done] = order.action === "buy" ? ["Bought", "bought"] : ["Sold", "sold"];
  const rest = `The other ${tickets(unfilled)} ${unfilled === 1 ? "was" : "were"} not ${done}`;
  const back = order.action === "buy" ? "Their money is in your balance." : "You still have them.";
  return `${did} ${order.qty - unfilled} ${SIDE[order.side]}. ${rest}, as one order meets at most 10 waiting orders. ${back}`;
}

/** One button for both: "Move $10.00 and buy 20 YES for $12.40". */
export const moveAndWords = (notes: number, then: string) =>
  `Move ${dollars(BigInt(notes) * NOTE)} and ${then.charAt(0).toLowerCase()}${then.slice(1)}`;

/** What makes YES win in a market on a price, read from the chain: the question may say anything. */
export const condition = ({ asset, price }: Target) =>
  `${asset} costs ${assetPrice(price)} or more at closing`;
