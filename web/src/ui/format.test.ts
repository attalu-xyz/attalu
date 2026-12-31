import { expect, test } from "vitest";
import { absoluteDate, cents, dollars, percent, relativeDate } from "./format";

test("prices and chances", () => {
  expect(cents(62)).toBe("62¢");
  expect(percent(61.6)).toBe("62%");
});

test("dollars are shown to the cent and never rounded up", () => {
  expect(dollars(0n)).toBe("$0.00");
  expect(dollars(10_000_000n)).toBe("$1.00");
  expect(dollars(19_999_999n)).toBe("$1.99");
  expect(dollars(12_345_670_500_000n)).toBe("$1,234,567.05");
  expect(dollars(-5_000_000n)).toBe("-$0.50");
  expect(dollars(-1n)).toBe("$0.00");
});

test("dates", () => {
  const now = 1_800_000_000_000;
  const at = now / 1000;
  expect(relativeDate(at + 3 * 86_400, now)).toBe("in 3 days");
  expect(relativeDate(at - 7200, now)).toBe("2 hours ago");
  expect(relativeDate(at + 90, now)).toBe("in 1 minute");
  expect(relativeDate(at - 5, now)).toBe("just now");
  expect(absoluteDate(at)).toContain("2027");
});
