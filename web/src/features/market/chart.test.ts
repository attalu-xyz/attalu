import { expect, test } from "vitest";
import { nearest, plot } from "./chart";

test("a step line through real trades only, and snapping to the latest of the nearest", () => {
  const { points, line, y } = plot(
    [
      { at: 0, yesPrice: 40, qty: 1 },
      { at: 50, yesPrice: 60, qty: 1 },
      { at: 100, yesPrice: 50, qty: 1 },
      { at: 100, yesPrice: 55, qty: 1 },
    ],
    296,
  );
  expect(points.map((p) => p.x)).toEqual([44, 144, 244, 244]);
  expect(line).toBe(`M44,${y(40)}H144V${y(60)}H244V${y(50)}H244V${y(55)}`);
  expect(nearest(points, 100)).toBe(1);
  expect(nearest(points, 999)).toBe(3);
  expect(plot([], 300).line).toBe("");
});
