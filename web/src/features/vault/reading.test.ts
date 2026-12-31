import { expect, test } from "vitest";
import { DOLLAR } from "../../exchange/exchange";
import { crowdReading, mostDollars, quiz } from "./reading";

test("hiding is called weak below 20 deposits and not from 20 on", () => {
  expect(crowdReading(19).weak).toBe(true);
  expect(crowdReading(20).weak).toBe(false);
});

test("only whole notes the wallet can pay for", () => {
  expect(mostDollars(9n * DOLLAR)).toBe(0);
  expect(mostDollars(59n * DOLLAR)).toBe(50);
  expect(mostDollars(5000n * DOLLAR)).toBe(900);
});

test("the quiz asks three different words in order and offers the right one", () => {
  const phrase = "acorn album almond amber anchor apple apron arrow";
  const words = phrase.split(" ");
  for (let run = 0; run < 50; run++) {
    const asked = quiz(phrase);
    expect(new Set(asked.map((q) => q.position)).size).toBe(3);
    expect(asked.map((q) => q.position)).toEqual(asked.map((q) => q.position).sort((a, b) => a - b));
    for (const q of asked) {
      expect(q.answer).toBe(words[q.position - 1]);
      expect(q.choices).toContain(q.answer);
      expect(new Set(q.choices).size).toBe(4);
    }
  }
});
