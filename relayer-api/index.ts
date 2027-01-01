/** What the app and the relayer have to agree on: the requests, the answers and the opening of a fee account. */
import { Account, BASE_FEE, Operation, type Transaction, TransactionBuilder } from "@stellar/stellar-sdk";

/** The body of `/spend`. That of `/pay` is a transaction in XDR. */
export interface SpendRequest {
  /** The hidden account whose market balance gets the note. */
  to: string;
  /** The fee account of `to`, which sends its calls. */
  payer: string;
  /** Both in hex. */
  publics: string;
  proof: string;
  /** `openingOf` signed by `payer`, when it has no account yet. */
  opening?: string;
}

/** Why the relayer did not do what it was asked. */
export type Refusal =
  | "bad-input"
  | "wrong-signer"
  /** The sequence number in the request was used meanwhile: sign again. */
  | "busy"
  /** The account did not come out of this relayer, so it pays for itself. */
  | "yourself"
  | "no-fees"
  | "offline"
  /** Sent, and the node never said whether it went through: it may still. */
  | "unconfirmed"
  /** Others changed the same thing first, each time it was tried. */
  | "outrun"
  | "unknown";

/** Empty when it did as asked. `address` is the relayer's own, the answer to any other path. */
export interface Answer {
  address?: string;
  refusal?: Refusal;
}

/**
 * Creates the account of `to` with no XLM, its reserve held by the relayer (CAP-33), which gets it back
 * if the account is ever merged. Both sides build it themselves, so neither signs what the other made up.
 */
export function openingOf(
  relayer: string,
  sequence: string,
  to: string,
  maxTime: number | string,
  networkPassphrase: string,
): Transaction {
  return new TransactionBuilder(new Account(relayer, sequence), {
    fee: BASE_FEE,
    networkPassphrase,
    timebounds: { minTime: 0, maxTime },
  })
    .addOperation(Operation.beginSponsoringFutureReserves({ sponsoredId: to }))
    .addOperation(Operation.createAccount({ destination: to, startingBalance: "0" }))
    .addOperation(Operation.endSponsoringFutureReserves({ source: to }))
    .build();
}
