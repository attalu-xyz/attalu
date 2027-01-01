import { expect, test } from "vitest";
import { DOLLAR } from "../../exchange/exchange";
import { crowdReading, mostDollars } from "./reading";

test("hiding is called weak below 20 deposits and not from 20 on", () => {
  expect(crowdReading(19).weak).toBe(true);
  expect(crowdReading(20).weak).toBe(false);
});

test("only whole notes the wallet can pay for", () => {
  expect(mostDollars(9n * DOLLAR)).toBe(0);
  expect(mostDollars(59n * DOLLAR)).toBe(50);
  expect(mostDollars(5000n * DOLLAR)).toBe(900);
});
