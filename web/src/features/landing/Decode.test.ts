import { expect, test } from "vitest";
import { scrambled } from "./Decode";

test("letters before the reached one, and spaces, are already the real ones", () => {
  const out = scrambled("zero knowledge", 4, () => 0);
  expect(out).toBe("zero aaaaaaaaa");
  expect(scrambled("zero knowledge", 14, () => 0.5)).toBe("zero knowledge");
});
