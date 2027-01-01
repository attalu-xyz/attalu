/** Every failure in words a person can act on. */
import { ExchangeError, type Refusal } from "../exchange/exchange";

const WORDS: Record<Refusal, string> = {
  "not-enough-money": "Not enough money for this. Lower the amount or add money first.",
  "not-enough-tickets": "You do not have that many tickets. Lower the number.",
  closed: "This market has closed to new bets.",
  "already-resolved": "This market already has its result. Claim your winnings instead.",
  "too-early": "This is not possible until the market has closed or has its result.",
  "price-full": "No more orders fit at this price. Try another price.",
  "too-many-orders": "You have too many open orders in this market. Cancel one first.",
  "bad-input": "Something in the form is not allowed. Check the values and try again.",
  "cannot-receive": "That address cannot receive these dollars. Check it, or use a wallet that holds them.",
  "wrong-signer":
    "The wallet signed with another account or for another network, so nothing was sent. Pick the connected account in your wallet and try again.",
  "not-found": "That market or order is no longer there. Refresh and try again.",
  "not-admin": "Only one of the admins can do this.",
  "too-late": "Somebody was faster, or the time to answer is over. Look at the market again.",
  "no-price":
    "The price oracles have no price for the closing time yet, or are too far apart. Try again in a few minutes. A day after closing, people answer instead.",
  declined: "The signature was declined, so nothing changed.",
  "no-fees":
    "The network fee of this private step could not be paid right now. Your money is where it was. Try again later.",
  offline: "Could not reach the network. Check your connection and try again.",
  unconfirmed:
    "Sent, but the network has not said whether it went through, and it may still. Check your money and orders before you try again.",
  outrun:
    "Others were faster at the same moment, so nothing happened. Your money is where it was. Try again.",
  unknown: "Something went wrong. Try again.",
};

/** What a failure says when it may still go through: trying again could do it twice. */
export const UNCONFIRMED = WORDS.unconfirmed;

/** A refusal of the app's own, already in words. */
export class NotReady extends Error {}

export function explain(error: unknown): string {
  if (error instanceof NotReady) return error.message;
  return WORDS[error instanceof ExchangeError ? error.refusal : "unknown"];
}
