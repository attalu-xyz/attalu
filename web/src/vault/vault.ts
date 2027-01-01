import type { Signer, Usd } from "../exchange/exchange";
import { DOLLAR } from "../exchange/exchange";

export const NOTE: Usd = 10n * DOLLAR;
/** In one deposit. A note costs two ledger writes and a transaction may do 200, so 98 just fit. */
export const MOST_NOTES = 90;

/** The hidden account that notes taken out without a bet pass through. Markets count from 1. */
export const EXIT = 0;

export type FundStep = "proving" | "sending";

/** The user's side of the vault: notes and hidden accounts, all derived from one recovery secret. */
export interface Vault {
  /** Deposits ever made by anybody: the crowd one hides in. */
  crowd(): Promise<number>;
  /** Own notes not spent yet, found again from the recovery secret alone. */
  notes(): Promise<number>;
  /** Buys `count` notes with money from the wallet of `from`. */
  deposit(from: Signer, count: number): Promise<void>;
  /** The key that bets for the user in one market, the same every time. */
  account(marketId: number): Promise<Signer>;
  /**
   * Moves `count` notes into the balance of that market's hidden account. Never signed by, or paid from,
   * a known wallet. `again` tries the request that just failed once more: `count` then also counts the
   * notes it moved already, and none is moved twice. `seen` is the balance of that account `count` was
   * worked out from: notes that arrived since, such as one whose spend landed after a reload, are not
   * moved a second time.
   */
  fund(
    marketId: number,
    count: number,
    onStep: (step: FundStep, note: number) => void,
    again?: boolean,
    seen?: Usd,
  ): Promise<void>;
}

/** Where the recovery secret lives on this device. */
export interface Recovery {
  exists(): boolean;
  /** Twelve or more plain words; makes the secret on first use. */
  phrase(): string;
  confirmSaved(): void;
  isSaved(): boolean;
  /** Throws if the words are not a valid phrase. Replaces what is there. */
  restore(phrase: string): void;
}
