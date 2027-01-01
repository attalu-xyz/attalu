import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Odds } from "./Odds";

afterEach(cleanup);

test("a price on one side names both percentages, which add up to 100", () => {
  const { container } = render(<Odds chance={78} sold={{ yes: false, no: true }} />);
  expect(container.textContent).toBe("Yes 78%No 22%");
});

test("with nobody selling either side there is no percentage", () => {
  const { container } = render(<Odds chance={50} sold={{ yes: false, no: false }} />);
  expect(container.textContent).toBe("Yes –No –");
});
