import type { Signer } from "../exchange/exchange";

export type Mode = "public" | "private";

/** Who the user is right now. Screens ask it who signs and never look at the mode to decide that. */
export interface Session {
  mode: Mode;
  /** The connected wallet, whatever the mode. */
  wallet: Signer | null;
  connect(): Promise<void>;
  disconnect(): void;
  /** Public: the wallet. Private: the hidden account of that market. Null if there is none yet. */
  signerFor(marketId: number): Promise<Signer | null>;
  /** Addresses whose money the portfolio shows in this mode, with the market each is bound to, if any, or `EXIT`. */
  accounts(): Promise<{ address: string; marketId: number | null }[]>;
}
