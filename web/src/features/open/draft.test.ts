import { beforeEach, describe, expect, it } from "vitest";
import {
  bytes,
  type Draft,
  EMPTY,
  LIMITS,
  level,
  loadDraft,
  problems,
  saveDraft,
  toNewMarket,
} from "./draft";

const now = new Date("2027-01-01T00:00").getTime() / 1000;
const good: Draft = {
  ...EMPTY,
  question: "Will it rain in Hanoi?",
  win: "The city station reports any rain that day.",
  source: "weather.example",
  closes: "2027-02-01T12:00",
};

describe("open a market", () => {
  beforeEach(() => localStorage.clear());

  it("sends the person's condition and says NO wins otherwise", () => {
    const { rules } = toNewMarket(good);
    expect(rules).toContain(good.win);
    expect(rules).toContain("also if the event is cancelled or late, NO wins");
  });

  it("does not say YES if twice", () => {
    for (const start of ["YES if ", "yes if: ", "Yes  If:"]) {
      const { rules } = toNewMarket({ ...good, win: `${start}${good.win}` });
      expect(rules.startsWith(`YES wins only if: ${good.win}`), start).toBe(true);
    }
    expect(toNewMarket({ ...good, win: "Yes iffy weather ends." }).rules).toContain("if: Yes iffy");
    expect(problems({ ...good, win: "YES if it rains there." }, now).win).toBeDefined();
  });

  it("writes a price market itself, and asks only for the price and the time", () => {
    const draft: Draft = { ...EMPTY, kind: "price", level: "$100,000.5", closes: "2027-02-01T12:00" };
    expect(problems(draft, now)).toEqual({});
    const market = toNewMarket(draft);
    expect(market.target).toEqual({ asset: "BTC", price: 1_000_005_000_000n });
    expect(market.question).toMatch(/^Will BTC cost \$100,000\.5 or more at 2027-\d\d-\d\d \d\d:\d\d UTC\?$/);
    expect(market.rules).toContain("In every other case, NO wins.");
    for (const part of [market.question, market.source]) expect(bytes(part)).toBeLessThanOrEqual(200);
    for (const bad of ["", "0", "abc", "-5", "1.12345678", "1e5"]) {
      expect(Object.keys(problems({ ...draft, level: bad }, now)), bad).toEqual(["level"]);
    }
    expect(level("0.105")).toBe(1_050_000n);
    // The preview reads it while it is still empty.
    expect(toNewMarket({ ...EMPTY, kind: "price" }).question).toContain("at the closing time?");
    expect(toNewMarket(good).target).toBeUndefined();
  });

  it("counts bytes, not letters", () => {
    expect(bytes("mưa")).toBe(4);
    expect(problems({ ...good, question: "ữ".repeat(66) }, now).question).toBeUndefined();
    expect(problems({ ...good, question: "ữ".repeat(67) }, now).question).toContain("by 1 bytes");
  });

  it("never sends rules over the contract's 2000 bytes", () => {
    const win = "a".repeat(LIMITS.win.max);
    expect(problems({ ...good, win }, now).win).toBeUndefined();
    expect(bytes(toNewMarket({ ...good, win }).rules)).toBeLessThanOrEqual(2000);
    expect(problems({ ...good, win: `${win}a` }, now).win).toBeDefined();
  });

  it("wants every part, and a closing time within 366 days", () => {
    expect(Object.keys(problems(EMPTY, now))).toEqual(["question", "win", "source", "closes"]);
    expect(problems(good, now)).toEqual({});
    expect(problems({ ...good, closes: "2026-12-31T23:59" }, now).closes).toContain("future");
    expect(problems({ ...good, closes: "2028-01-03T00:00" }, now).closes).toContain("366");
  });

  it("survives a reload and broken storage", () => {
    saveDraft(good);
    expect(loadDraft()).toEqual(good);
    localStorage.setItem("open-market-draft", '{"question": 4');
    expect(loadDraft()).toEqual(EMPTY);
    localStorage.setItem("open-market-draft", "null");
    expect(loadDraft()).toEqual(EMPTY);
  });
});
