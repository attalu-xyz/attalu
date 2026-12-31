import { expect, test } from "vitest";
import { type Account, type Book, DOLLAR } from "../../exchange/exchange";
import { demoWorld } from "../../exchange/seed";
import { chance, claimable, funding, payout, quote, setAside, ticketsFor } from "./money";

const book: Book = {
  asks: [
    { price: 60, qty: 10 },
    { price: 64, qty: 20 },
    { price: 70, qty: 5 },
  ],
  bids: [
    { price: 55, qty: 8 },
    { price: 50, qty: 30 },
  ],
};
const usd = (n: number) => BigInt(Math.round(n * 100)) * (DOLLAR / 100n);

test("a market order walks the levels: total, average, worst price", () => {
  expect(quote(book, "buy", 25, null)).toMatchObject({
    matched: 25,
    waiting: 0,
    now: usd(10 * 0.6 + 15 * 0.64),
    average: 62.4,
    best: 60,
    worst: 64,
    limit: 64,
    far: false,
  });
  expect(quote(book, "buy", 31, null)).toMatchObject({ limit: 70, far: true });
});

test("beyond the book the rest waits at the worst price shown", () => {
  expect(quote(book, "buy", 40, null)).toMatchObject({
    matched: 35,
    waiting: 5,
    limit: 70,
    later: usd(3.5),
  });
});

test("a price of one's own matches only what is at least that good", () => {
  expect(quote(book, "buy", 25, 60)).toMatchObject({ matched: 10, waiting: 15, later: usd(9), limit: 60 });
  expect(quote(book, "buy", 5, 40)).toMatchObject({ matched: 0, waiting: 5, average: null, worst: null });
});

test("selling: what comes in now and what waits", () => {
  expect(quote(book, "sell", 20, 55)).toMatchObject({
    matched: 8,
    waiting: 12,
    now: usd(4.4),
    later: usd(6.6),
  });
  expect(quote(book, "sell", 10, null)).toMatchObject({ limit: 50, now: usd(5.4), waiting: 0 });
});

test("nothing to quote from an empty book without a price", () => {
  expect(quote({ bids: [], asks: [] }, "buy", 5, null)).toBeNull();
  expect(quote(book, "buy", 0, null)).toBeNull();
});

test("buying by dollars rounds down to whole tickets", () => {
  expect(ticketsFor(book, usd(5), null)).toBe(8); // 8 x 60c = $4.80
  expect(ticketsFor(book, usd(10), null)).toBe(16); // $6 + 6 x 64c = $9.84
  expect(ticketsFor(book, usd(0.59), null)).toBe(0);
  expect(ticketsFor(book, usd(30), null)).toBe(46); // the whole book for $22.30, 11 more waiting at 70c
  expect(ticketsFor(book, usd(10), 60)).toBe(16); // 10 match, 6 wait at 60c
  expect(ticketsFor({ bids: [], asks: [] }, usd(10), null)).toBe(0);
  const q = quote(book, "buy", ticketsFor(book, usd(10), null), null);
  expect(q && q.now + q.later <= usd(10)).toBe(true);
});

test("a ticket pays $1 if right; signing sets aside the worst price for all", () => {
  expect(payout(25)).toBe(usd(25));
  const q = quote(book, "buy", 25, null);
  expect(q && setAside(q)).toBe(usd(16));
});

test("notes to move come from the balance", () => {
  expect(funding(0n, usd(16))).toMatchObject({ needed: 2 });
  expect(funding(0n, usd(16)).stays(2)).toBe(usd(4));
  expect(funding(usd(10), usd(16)).needed).toBe(1); // one note already arrived before a reload
  expect(funding(usd(20), usd(16)).needed).toBe(0);
  expect(funding(0n, usd(20)).needed).toBe(2);
});

test("claiming counts offered winners and hands back buy orders", () => {
  const account: Account = {
    balance: 0n,
    wallet: 0n,
    positions: [{ marketId: 1, yes: 10, no: 4 }],
    orders: [
      { id: 1, marketId: 1, action: "sell", side: "yes", price: 70, qty: 3 },
      { id: 2, marketId: 1, action: "buy", side: "no", price: 20, qty: 5 },
      { id: 3, marketId: 2, action: "buy", side: "no", price: 20, qty: 5 },
    ],
  };
  expect(claimable(account, 1, "yes")).toMatchObject({ winning: 13, pays: usd(13), returned: usd(1) });
});

/** After closing only tickets can be bought: `useBook` knows that, `Market.bestBid` does not. */
test("after closing the price to buy comes from the book, not from the best bid", async () => {
  const { exchange } = await demoWorld();
  const closed = (await exchange.markets()).find((m) => m.result === null && m.closesAt < Date.now() / 1000);
  if (!closed) throw new Error("the demo has a closed market");
  const asks = (await exchange.book(closed.id, "yes")).asks;
  expect(closed.bestBid.no).not.toBeNull();
  expect(asks[0]?.price).toBeGreaterThan(100 - (closed.bestBid.no as number));
});

test("the chance sits between the offers, or takes the only one", () => {
  expect(chance({ yes: 60, no: 36 })).toBe(62);
  expect(chance({ yes: null, no: 36 })).toBe(64);
  expect(chance({ yes: null, no: null })).toBeNull();
});

test("the last trade is not what a buyer pays now", async () => {
  const { exchange } = await demoWorld();
  const market = (await exchange.markets()).find((m) => m.question.includes("community fund"));
  if (!market) throw new Error("the demo has this market");
  const last = (await exchange.trades(market.id)).at(-1)?.yesPrice;
  const q = quote(await exchange.book(market.id, "yes"), "buy", 1, null);
  expect([last, q?.limit]).toEqual([62, 64]);
});
