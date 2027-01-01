/** The market, as the app sees it. Dollars are bigint units of 1e-7, prices whole cents. */
export type Side = "yes" | "no";
export type Usd = bigint;
export const DOLLAR: Usd = 10_000_000n;
export const CENT: Usd = 100_000n;

export const other = (side: Side): Side => (side === "yes" ? "no" : "yes");

export interface Market {
  id: number;
  creator: string;
  question: string;
  rules: string;
  source: string;
  /** Unix seconds. No new pairs from then on; the result may be known. */
  closesAt: number;
  result: Side | null;
  /** Pairs in existence; each holds $1. */
  pairs: number;
  /** Cents the best buyer of each side offers, resting orders only. */
  bestBid: Record<Side, number | null>;
}

export interface Level {
  price: number;
  qty: number;
}
/** Seen from one side: `asks` is what buyers of it pay, `bids` what sellers get. Best first. */
export interface Book {
  bids: Level[];
  asks: Level[];
}

export interface Trade {
  at: number;
  yesPrice: number;
  qty: number;
}

export interface Order {
  action: "buy" | "sell";
  side: Side;
  /** Cents: the most a buyer pays, the least a seller takes. */
  price: number;
  qty: number;
}
export interface RestingOrder extends Order {
  id: number;
  marketId: number;
}

/** What became of an order. */
export interface Placed {
  /** The resting order, if part of it waits in the book. */
  order: number | null;
  /** Tickets given back: after meeting 10 waiting orders the rest would have met more. */
  unfilled: number;
}

export interface Position {
  marketId: number;
  yes: number;
  no: number;
}
export interface Account {
  balance: Usd;
  /** Dollars in the wallet, outside the market. */
  wallet: Usd;
  positions: Position[];
  orders: RestingOrder[];
}

export interface NewMarket {
  question: string;
  rules: string;
  source: string;
  closesAt: number;
  /** Makes it a market on a price, which the oracles settle. */
  target?: Target;
}

/** YES wins if `asset` costs `price` or more at closing. */
export interface Target {
  asset: string;
  price: Usd;
}
/** What is known about how a market without a result will get one. */
export interface Resolution {
  target: Target | null;
  /** The last answer, which becomes the result unless somebody disagrees before `deadline`. */
  answer: { side: Side; by: string; deadline: number } | null;
  /** What the next answer puts down; 0 once the admins decide. */
  bond: Usd;
  /** Unix seconds from which anyone may answer. */
  peopleFrom: number;
  /** Seconds an answer has to stand. */
  window: number;
  admins: { address: string; vote: Side | null }[];
}

/** Somebody who can sign: a wallet extension or a key held by the app. */
export interface Signer {
  address: string;
  sign(transactionXdr: string): Promise<string>;
  /**
   * Sends what `sign` gave through somebody who pays its fee. "busy" is for a sequence number already
   * used, "yourself" for an account that has XLM of its own. Without it the signer sends and pays.
   */
  relay?(signedXdr: string): Promise<"sent" | "busy" | "yourself">;
  /** When `address` is a contract, which cannot send: then `sign` is the key of another account, which can. */
  contract?: {
    /** The account that sends the calls and pays for them. It decides nothing. */
    source: string;
    /** The contract's own signature of what it approves. */
    approve(payload: Uint8Array): Uint8Array;
    /** Puts the contract on chain, if it is not there yet. */
    open(): Promise<void>;
  };
}

/** Every refusal the app must be able to explain. Adapters map their own errors to these. */
export type Refusal =
  | "not-enough-money"
  | "not-enough-tickets"
  | "closed"
  | "already-resolved"
  | "too-early"
  | "price-full"
  | "too-many-orders"
  | "bad-input"
  | "cannot-receive"
  | "wrong-signer"
  | "not-found"
  | "not-admin"
  /** Somebody else answered first, or the time to disagree is over. */
  | "too-late"
  /** The price oracles are silent or disagree. */
  | "no-price"
  | "declined"
  /** Nobody pays the network fee of a hidden account right now. */
  | "no-fees"
  | "offline"
  /** Sent, and the network never said whether it went through: it may still. */
  | "unconfirmed"
  /** Others changed the same thing first, each time it was tried. Nothing happened. */
  | "outrun"
  | "unknown";
export class ExchangeError extends Error {
  constructor(
    readonly refusal: Refusal,
    options?: ErrorOptions,
  ) {
    super(refusal, options);
  }
}

/** `now` in Unix seconds. From the closing time on a market takes no new bets. */
export const isOpen = (market: Market, now: number) => market.result === null && now < market.closesAt;

/** Chance of YES from the prices somebody offers: the middle of the two, or the only one. */
export function chance({ yes, no }: Market["bestBid"]): number | null {
  if (yes !== null && no !== null) return (yes + 100 - no) / 2;
  if (yes !== null) return yes;
  return no === null ? null : 100 - no;
}

/** Cents to buy one ticket of `side` now: the rest of the dollar over the other side's best bid. */
export function buyPrice(bestBid: Market["bestBid"], side: Side): number | null {
  const against = bestBid[other(side)];
  return against === null ? null : 100 - against;
}

/** All methods reject with ExchangeError. Writes resolve once the change can be read back. */
export interface Exchange {
  /** Newest first. */
  markets(): Promise<Market[]>;
  market(id: number): Promise<Market>;
  book(id: number, side: Side): Promise<Book>;
  /** Oldest first, as far back as the network remembers. */
  trades(id: number): Promise<Trade[]>;
  /** With `marketId`, tickets and orders of that market only, which asks the network far less. */
  account(address: string, marketId?: number): Promise<Account>;

  open(who: Signer, market: NewMarket): Promise<number>;
  /**
   * Pays from the balance first, then from the wallet. Meets 10 waiting orders at most; if the rest
   * would meet more, its money goes to the balance, or its tickets back, instead of waiting.
   */
  place(who: Signer, marketId: number, order: Order): Promise<Placed>;
  cancel(who: Signer, orderId: number): Promise<void>;
  merge(who: Signer, marketId: number, qty: number): Promise<void>;
  /** First cancels the caller's orders left in the market; all the money stays in the balance. */
  claim(who: Signer, marketId: number): Promise<Usd>;
  /** The whole balance, to any address that can hold the dollars. */
  withdraw(who: Signer, to: string): Promise<Usd>;

  resolution(marketId: number): Promise<Resolution>;
  /** Says how a closed market ended, or disagrees with the last answer, and puts down the bond. */
  answer(who: Signer, marketId: number, side: Side): Promise<void>;
  /** Sets the result from the oracles, or from an answer that stood long enough. Anyone may. */
  settle(who: Signer, marketId: number): Promise<Side>;
  /** One of the admins, after the last round. */
  vote(admin: Signer, marketId: number, side: Side): Promise<void>;
}
