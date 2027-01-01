import { expect, test } from "vitest";
import { type Account, DOLLAR, type Market } from "../../exchange/exchange";
import { allInBalance, portfolio, waitingTotal } from "./money";

const market = (id: number, over: Partial<Market> = {}): Market => ({
  id,
  creator: "G",
  question: `Question ${id}?`,
  rules: "rules",
  source: "source",
  closesAt: 0,
  result: null,
  pairs: 0,
  bestBid: { yes: 60, no: null },
  ...over,
});
const account = (over: Partial<Account>): Account => ({
  balance: 0n,
  wallet: 0n,
  positions: [],
  orders: [],
  ...over,
});

test("a position carries the best bid, or none when nobody bids", () => {
  const { holdings, waiting } = portfolio(
    [
      {
        address: "G",
        marketId: null,
        account: account({ wallet: DOLLAR, positions: [{ marketId: 1, yes: 10, no: 5 }] }),
      },
    ],
    [market(1)],
  );
  expect(waiting).toEqual([]);
  expect(holdings[0]?.onAddress).toBe(0n);
  expect(holdings[0]?.lines).toEqual([
    { side: "yes", qty: 10, bid: 60, paysIfRight: 10n * DOLLAR },
    { side: "no", qty: 5, bid: null, paysIfRight: 5n * DOLLAR },
  ]);
});

test("claims count winning tickets, offered ones and held cash, and come before balances", () => {
  const { holdings, waiting } = portfolio(
    [
      {
        address: "G",
        marketId: null,
        account: account({
          balance: 2n * DOLLAR,
          positions: [
            { marketId: 1, yes: 3, no: 9 },
            { marketId: 2, yes: 4, no: 0 },
          ],
          orders: [
            { id: 1, marketId: 1, action: "sell", side: "yes", price: 70, qty: 2 },
            { id: 2, marketId: 1, action: "buy", side: "no", price: 50, qty: 4 },
          ],
        }),
      },
    ],
    [market(1, { result: "yes" }), market(2, { result: "no" })],
  );
  expect(waiting.map((w) => [w.kind, w.amount])).toEqual([
    ["claim", 7n * DOLLAR],
    ["withdraw", 2n * DOLLAR],
  ]);
  expect(waitingTotal(waiting)).toBe(9n * DOLLAR);
  // Market 2 was lost: listed, paying nothing, with nothing to claim.
  expect(holdings.map((h) => [h.market.id, h.lines[0]?.paysIfRight])).toEqual([[2, 0n]]);
});

test("a hidden account with only dollars on its address is still listed", () => {
  const { holdings } = portfolio(
    [{ address: "GH", marketId: 1, account: account({ wallet: 5n * DOLLAR }) }],
    [market(1)],
  );
  expect(holdings).toMatchObject([{ hidden: "GH", onAddress: 5n * DOLLAR, lines: [] }]);
});

test("only the wallet's balance left reads as a balance, anything else as waiting", () => {
  const balance = { kind: "withdraw", marketId: null, question: null, amount: DOLLAR } as const;
  expect(allInBalance([balance])).toBe(true);
  expect(allInBalance([balance, { ...balance, marketId: 1 }])).toBe(false);
  expect(
    allInBalance([balance, { kind: "claim", marketId: 1, question: "Q?", result: "yes", amount: DOLLAR }]),
  ).toBe(false);
});
