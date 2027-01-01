import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Odds } from "./Odds";

afterEach(cleanup);

test("a side nobody sells gets no percentage", () => {
  const { container } = render(<Odds chance={60} sold={{ yes: false, no: true }} />);
  expect(container.textContent).toBe("Yes –No 40%");
});
