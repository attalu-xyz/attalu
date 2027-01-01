import { afterEach, expect, it, vi } from "vitest";
import { relayerClient } from "./relayer";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** What `pay` makes of these answers in turn; null is one that got lost. */
async function paying(...answers: (object | null)[]) {
  vi.useFakeTimers();
  const sent: unknown[] = [];
  vi.stubGlobal("fetch", async (_: string, request: RequestInit) => {
    sent.push(request.body);
    const answer = answers.shift();
    if (!answer) throw new TypeError("Failed to fetch");
    return Response.json(answer);
  });
  const result = relayerClient("http://relayer", "Test", async () => null)
    .pay("signed")
    .catch((error) => error.refusal);
  await vi.runAllTimersAsync();
  return [await result, sent];
}

it("sends the same transaction again when the answer got lost, and never says it was not sent", async () => {
  expect(await paying({})).toEqual(["sent", ["signed"]]);
  expect(await paying({ refusal: "busy" })).toEqual(["busy", ["signed"]]);
  // It had arrived the first time.
  expect(await paying(null, { refusal: "busy" })).toEqual(["sent", ["signed", "signed"]]);
  expect(await paying({ refusal: "offline" }, {})).toEqual(["sent", ["signed", "signed"]]);
  expect(await paying(null, { refusal: "no-fees" })).toEqual(["no-fees", ["signed", "signed"]]);
  expect(await paying(null, null, null, null)).toEqual(["unconfirmed", Array(4).fill("signed")]);
});
