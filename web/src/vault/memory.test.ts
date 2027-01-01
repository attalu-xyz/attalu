import { beforeEach, describe, expect, it } from "vitest";
import { DOLLAR, type Signer } from "../exchange/exchange";
import { type MemoryExchange, memoryExchange } from "../exchange/memory";
import { localRecovery, type MemoryVault, memoryVault } from "./memory";
import { WORDS } from "./memory-words";
import { NOTE, type Recovery } from "./vault";

const wallet: Signer = { address: "GWALLET", sign: async (xdr) => xdr };
let exchange: MemoryExchange;
let recovery: Recovery;
let vault: MemoryVault;
let steps: string[];
const onStep = (step: string, note: number) => steps.push(`${step} ${note}`);
const hidden = async (market: number) =>
  (await exchange.account((await vault.account(market)).address)).balance;

beforeEach(() => {
  localStorage.clear();
  exchange = memoryExchange({ admin: "GADMIN" });
  exchange.mint(wallet.address, 100n * DOLLAR);
  recovery = localRecovery(localStorage);
  vault = memoryVault({ exchange, recovery });
  steps = [];
});

describe("memory vault", () => {
  it("turns wallet money into notes and notes into a hidden balance", async () => {
    expect([await vault.crowd(), await vault.notes(), recovery.exists()]).toEqual([143, 0, false]);
    await vault.deposit(wallet, 3);
    expect([await vault.crowd(), await vault.notes()]).toEqual([146, 3]);
    await vault.fund(1, 2, onStep);
    expect(steps).toEqual(["proving 1", "sending 1", "proving 2", "sending 2"]);
    expect([await vault.notes(), await hidden(1)]).toEqual([1, 2n * NOTE]);
    expect((await exchange.account(wallet.address)).wallet).toBe(70n * DOLLAR);
  });

  it("keeps one account per market, the same every time", async () => {
    const first = (await vault.account(1)).address;
    expect((await memoryVault({ exchange, recovery }).account(1)).address).toBe(first);
    expect((await vault.account(2)).address).not.toBe(first);
  });

  it.each(["proving", "sending"] as const)("resumes after %s fails, moving no note twice", async (step) => {
    await vault.deposit(wallet, 4);
    await vault.fund(1, 1, onStep);
    let calls = 0;
    // Fail at the second note.
    const failing = vault.fund(1, 3, (now, note) => {
      if (now === step && note === 2 && calls++ === 0) vault.failNext(step);
    });
    await expect(failing).rejects.toMatchObject({ refusal: step === "proving" ? "unknown" : "offline" });
    expect([await vault.notes(), await hidden(1)]).toEqual([2, 2n * NOTE]);
    steps = [];
    await vault.fund(1, 3, onStep, true);
    expect(steps).toEqual(["proving 2", "sending 2", "proving 3", "sending 3"]);
    expect([await vault.notes(), await hidden(1)]).toEqual([0, 4n * NOTE]);
  });

  it("charges nothing when a deposit fails", async () => {
    vault.failNext("deposit");
    await expect(vault.deposit(wallet, 1)).rejects.toMatchObject({ refusal: "offline" });
    expect([await vault.notes(), await vault.crowd()]).toEqual([0, 143]);
    await expect(vault.deposit(wallet, 11)).rejects.toMatchObject({ refusal: "not-enough-money" });
    await expect(vault.deposit(wallet, 0)).rejects.toMatchObject({ refusal: "bad-input" });
    await vault.deposit(wallet, 1);
    expect(await vault.notes()).toBe(1);
  });

  it("refuses to move notes it does not have", async () => {
    await expect(vault.fund(1, 1, onStep)).rejects.toMatchObject({ refusal: "not-enough-money" });
    expect(steps).toEqual([]);
  });

  it("finds notes again from the phrase alone", async () => {
    await vault.deposit(wallet, 2);
    const phrase = recovery.phrase();
    const address = (await vault.account(1)).address;
    localStorage.clear();
    recovery.phrase();
    expect(await vault.notes()).toBe(0);
    recovery.restore(`  ${phrase.toUpperCase()} `);
    expect([await vault.notes(), (await vault.account(1)).address]).toEqual([2, address]);
  });
});

describe("recovery", () => {
  it("makes twelve words once and remembers that they were saved", () => {
    const phrase = recovery.phrase();
    expect(phrase.split(" ")).toHaveLength(12);
    expect([recovery.phrase(), recovery.isSaved()]).toEqual([phrase, false]);
    recovery.confirmSaved();
    expect(localRecovery(localStorage).isSaved()).toBe(true);
  });

  it("refuses words that are not a phrase, and keeps what is there", () => {
    const phrase = recovery.phrase();
    const words = phrase.split(" ");
    const last = words.at(-1) as string;
    const wrong = [...words.slice(0, -1), WORDS[(WORDS.indexOf(last) + 1) % 256]].join(" ");
    for (const bad of ["", "acorn", wrong, words.slice(1).join(" "), `${phrase} acorn`]) {
      expect(() => recovery.restore(bad)).toThrow();
    }
    expect(recovery.phrase()).toBe(phrase);
  });

  it("has one word per byte", () => {
    expect(new Set(WORDS).size).toBe(256);
  });
});
