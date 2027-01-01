import { Keypair, Networks } from "@stellar/stellar-sdk";
import { afterEach, expect, it, vi } from "vitest";
import { keySigner } from "./chain";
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

/** Spends a note at a relayer that first says "busy" so many times; also how often it was asked to. */
async function spending(busy: number) {
  vi.useFakeTimers();
  const relayer = Keypair.random().publicKey();
  let asked = 0;
  vi.stubGlobal("fetch", async (url: string) => {
    if (!url.endsWith("/spend")) return Response.json({ address: relayer });
    return Response.json(asked++ < busy ? { refusal: "busy" } : {});
  });
  const payer = keySigner(Keypair.random(), Networks.TESTNET);
  const sequenceOf = async (address: string) => (address === relayer ? "1" : null);
  const proof = { publics: new Uint8Array(1), proof: new Uint8Array(1) };
  const result = relayerClient("http://relayer", Networks.TESTNET, sequenceOf)
    .spend("C", payer, proof)
    .then(
      () => "spent",
      (error) => error.refusal,
    );
  await vi.runAllTimersAsync();
  return [await result, asked];
}

it("waits while the relayer moves the notes of others, but not for ever", async () => {
  expect(await spending(12)).toEqual(["spent", 13]);
  expect(await spending(Number.POSITIVE_INFINITY)).toEqual(["no-fees", 21]);
});
