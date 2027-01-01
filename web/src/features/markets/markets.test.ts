import { describe, expect, it } from "vitest";
import { buyPrice, chance, type Market } from "../../exchange/exchange";
import { search, showOf, statusOf } from "./markets";

const market = (over: Partial<Market> = {}): Market => ({
  id: 1,
  creator: "G",
  question: "Trời Hà Nội có mưa không?",
  rules: "",
  source: "",
  closesAt: 1000,
  result: null,
  pairs: 0,
  bestBid: { yes: null, no: null },
  ...over,
});

describe("markets", () => {
  it("prices a ticket from the other side's best bid", () => {
    expect(buyPrice({ yes: 60, no: 36 }, "yes")).toBe(64);
    expect(buyPrice({ yes: 60, no: 36 }, "no")).toBe(40);
    expect(buyPrice({ yes: 60, no: null }, "yes")).toBeNull();
  });

  it("shows a chance only from offered prices", () => {
    expect(chance({ yes: 60, no: 36 })).toBe(62);
    expect(chance({ yes: 60, no: null })).toBe(60);
    expect(chance({ yes: null, no: 36 })).toBe(64);
    expect(chance({ yes: null, no: null })).toBeNull();
  });

  it("closes at the closing time and resolves with a result", () => {
    expect(statusOf(market(), 999)).toBe("open");
    expect(statusOf(market(), 1000)).toBe("waiting");
    expect(statusOf(market({ result: "no" }), 1)).toBe("resolved");
    expect(showOf("nonsense")).toBe("open");
  });

  it("searches questions with or without accents", () => {
    expect(search([market()], " ha noi ")).toHaveLength(1);
    expect(search([market()], "snow")).toHaveLength(0);
  });
});
