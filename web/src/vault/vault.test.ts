// @vitest-environment node
/** How `fund` behaves through `Vault` only, so that the demo's vault answers to the same tests. */
import { beforeEach, describe, expect, it } from "vitest";
import { DOLLAR, type Signer } from "../exchange/exchange";
import { memoryExchange } from "../exchange/memory";
import { localRecovery, memoryVault } from "./memory";
import { NOTE, type Vault } from "./vault";

export interface FundHarness {
  vault: Vault;
  deposit(notes: number): Promise<void>;
  /** Notes moved into the hidden account of market 1. */
  moved(): Promise<number>;
  /** The next `k` spends land, the one after fails before it lands. */
  breakAfter(k: number): void;
}

export function describeFund(name: string, make: () => Promise<FundHarness>) {
  describe(name, () => {
    let h: FundHarness;
    let steps: string[];
    const onStep = (step: string, note: number) => steps.push(`${step} ${note}`);
    const state = async () => [await h.moved(), await h.vault.notes()];

    beforeEach(async () => {
      h = await make();
      steps = [];
    });

    it("finishes the request that failed when tried again, moving no note twice", async () => {
      await h.deposit(4);
      h.breakAfter(1);
      await expect(h.vault.fund(1, 3, onStep)).rejects.toThrow();
      expect(await state()).toEqual([1, 3]);
      steps = [];
      await h.vault.fund(1, 3, onStep, true);
      expect(steps).toEqual(["proving 2", "sending 2", "proving 3", "sending 3"]);
      expect(await state()).toEqual([3, 1]);
    });

    it("moves what a changed order asks for after a failure, fewer or more", async () => {
      await h.deposit(6);
      h.breakAfter(1);
      await expect(h.vault.fund(1, 5, onStep)).rejects.toThrow();
      await h.vault.fund(1, 1, onStep);
      expect(await state()).toEqual([2, 4]);
      await h.vault.fund(1, 3, onStep);
      expect(await state()).toEqual([5, 1]);
    });

    it("moves nothing when it has too few notes", async () => {
      await h.deposit(1);
      await expect(h.vault.fund(1, 2, onStep)).rejects.toMatchObject({ refusal: "not-enough-money" });
      expect([steps, await state()]).toEqual([[], [0, 1]]);
    });
  });
}

describeFund("memory vault", async () => {
  const items = new Map<string, string>();
  const storage = {
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
  } as Storage;
  const wallet: Signer = { address: "GWALLET", sign: async (xdr) => xdr };
  const exchange = memoryExchange({ admin: "GADMIN" });
  exchange.mint(wallet.address, 1000n * DOLLAR);
  const vault = memoryVault({ exchange, recovery: localRecovery(storage) });
  return {
    vault,
    deposit: (notes) => vault.deposit(wallet, notes),
    moved: async () => Number((await exchange.account((await vault.account(1)).address)).balance / NOTE),
    breakAfter: (k) => vault.failNext("sending", k),
  };
});
