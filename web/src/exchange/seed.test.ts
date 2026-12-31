// @vitest-environment node
import { expect, it } from "vitest";
import { demoWorld } from "./seed";

it("builds open, waiting and resolved markets with history, a book and something to claim", async () => {
  const { exchange, me } = await demoWorld();
  const markets = await exchange.markets();
  const now = Date.now() / 1000;
  const kinds = markets.map((m) => (m.result ? "resolved" : m.closesAt > now ? "open" : "waiting"));
  expect(markets.length).toBeGreaterThanOrEqual(8);
  expect(new Set(kinds)).toEqual(new Set(["open", "waiting", "resolved"]));

  for (const market of markets) {
    const trades = await exchange.trades(market.id);
    expect(trades.length).toBeGreaterThan(2);
    expect(trades.map((t) => t.at)).toEqual(trades.map((t) => t.at).toSorted((a, b) => a - b));
    expect(Math.max(...trades.map((t) => t.at))).toBeLessThanOrEqual(now);
    const book = await exchange.book(market.id, "yes");
    expect(book.bids.length).toBeGreaterThan(0);
    // An open market's book is not crossed.
    if (!market.result && market.closesAt > now) {
      expect(book.bids[0]?.price).toBeLessThan(book.asks[0]?.price as number);
    }
  }

  const mine = await exchange.account(me.address);
  expect(mine.orders.length).toBeGreaterThan(0);
  expect(mine.wallet).toBeGreaterThan(0n);
  const won = mine.positions.filter((p) => {
    const result = markets.find((m) => m.id === p.marketId)?.result;
    return result && p[result] > 0;
  });
  expect(won.length).toBeGreaterThan(0);
});
