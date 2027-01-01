// @vitest-environment node
/** How the market adapter reads the contract's answers, with the RPC node left out. */
import { beforeEach, expect, it, vi } from "vitest";
import { chainExchange } from "./chain";

const chain = vi.hoisted(() => ({ view: vi.fn(), invoke: vi.fn() }));
vi.mock("./chain-invoke", async (original) => ({ ...(await original<object>()), chainClient: () => chain }));

const exchange = chainExchange({
  rpcUrl: "https://rpc.invalid",
  passphrase: "Test",
  marketId: "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM",
  oracleId: "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM",
  tokenId: "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM",
});
/** Bytes that are not UTF-8, which the SDK hands over as they are. */
const broken = Uint8Array.of(0x57, 0xff, 0x68, 0x79);

beforeEach(() => {
  chain.view.mockImplementation(async (_: string, method: string) => {
    if (method === "count") return 1;
    if (method === "get_rules") return broken;
    return {
      creator: "GA",
      question: broken,
      source: broken,
      opens: 100n,
      pairs: 0n,
      yes_cash: 0n,
      yes_tickets: 0n,
      no_cash: 0n,
      no_tickets: 0n,
      result: null,
    };
  });
});

it("reads text that is not UTF-8 as text, so that one market cannot break the list", async () => {
  const [market] = await exchange.markets();
  expect(market).toMatchObject({ question: "W\uFFFDhy", rules: "W\uFFFDhy", source: "W\uFFFDhy" });
});

it("tells how much of a bid was given back", async () => {
  const who = {
    address: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
    sign: async (x: string) => x,
  };
  const order = { action: "buy", side: "yes", price: 50, qty: 12 } as const;
  chain.invoke.mockResolvedValueOnce({ order: 0, unfilled: 2n });
  expect(await exchange.place(who, 1, order)).toEqual({ order: null, unfilled: 2 });
  chain.invoke.mockResolvedValueOnce({ order: 7n, unfilled: 0n });
  expect(await exchange.place(who, 1, order)).toEqual({ order: 7, unfilled: 0 });
});
