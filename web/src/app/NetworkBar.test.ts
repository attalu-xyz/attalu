import { expect, test } from "vitest";
import { barWords } from "./NetworkBar";

test("the bar names the network it is on, and is gone on mainnet", () => {
  expect(barWords(false, "Test SDF Network ; September 2015")).toBe(
    "Testnet: test money and unaudited code.",
  );
  expect(barWords(false, "Standalone Network ; February 2017")).toBe(
    "Local network: test money and unaudited code.",
  );
  expect(barWords(false, "Public Global Stellar Network ; September 2015")).toBeNull();
  expect(barWords(true, "Public Global Stellar Network ; September 2015")).toMatch(/^Demo:/);
});
