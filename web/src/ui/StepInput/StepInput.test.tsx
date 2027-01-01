import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, expect, test } from "vitest";
import { StepInput } from "./StepInput";

afterEach(cleanup);

function Notes() {
  const [value, setValue] = useState(10);
  return <StepInput label="Amount" value={value} onChange={setValue} min={10} max={95} step={10} />;
}

test("typed amounts are clamped to the range and the step when the box is left", async () => {
  const user = userEvent.setup();
  render(<Notes />);
  const box = screen.getByRole<HTMLInputElement>("textbox", { name: "Amount" });
  for (const [typed, kept] of [
    ["44", "40"],
    ["999", "90"],
    ["1", "10"],
    ["", "10"],
  ] as const) {
    await user.clear(box);
    if (typed) await user.type(box, typed);
    await user.tab();
    expect(box.value).toBe(kept);
  }
  await user.click(screen.getByRole("button", { name: "More amount" }));
  expect(box.value).toBe("20");
});

test("a decimal part is dropped, never glued onto the whole number", async () => {
  const user = userEvent.setup();
  render(<Notes />);
  const box = screen.getByRole<HTMLInputElement>("textbox", { name: "Amount" });
  for (const [typed, kept] of [
    ["25.5", "30"],
    ["40,5", "40"],
    ["1.50", "10"],
    [".5", "10"],
  ] as const) {
    await user.clear(box);
    await user.type(box, typed);
    expect(screen.getByText("Whole numbers only.")).toBeDefined();
    await user.tab();
    expect(box.value).toBe(kept);
  }
});
