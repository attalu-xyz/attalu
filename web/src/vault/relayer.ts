/** The app's side of the relayer in `src/relayer`, which pays the network for hidden accounts. */
import { bytesToHex } from "@noble/hashes/utils.js";
import { Account, BASE_FEE, Operation, type Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { ExchangeError, type Refusal, type Signer } from "../exchange/exchange";
import type { Proof } from "./prover/client";

export interface Relayer {
  /** Spends a note into the market balance of `to`, and first opens the account of `payer`, which sends its calls. */
  spend(to: string, payer: Signer, proof: Proof): Promise<void>;
  /** As `Signer.relay`. */
  pay(transactionXdr: string): Promise<"sent" | "busy" | "yourself">;
}

/** What the relayer answers when it does not do what it was asked. */
export type Denial = { refusal: Refusal | "busy" | "yourself" };
export interface SpendRequest {
  to: string;
  payer: string;
  /** Both in hex. */
  publics: string;
  proof: string;
  /** `openingOf` signed by `payer`, when it has no account yet. */
  opening?: string;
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

export function relayerClient(
  url: string,
  passphrase: string,
  sequenceOf: (address: string) => Promise<string | null>,
): Relayer {
  /** Null when it did as asked. Nothing but the body identifies the asker, and no preflight is needed. */
  async function ask(path: string, body?: string) {
    const answer = await fetch(url.replace(/\/$/, "") + path, {
      method: body === undefined ? "GET" : "POST",
      body,
      credentials: "omit",
      referrerPolicy: "no-referrer",
    })
      .then((response) => response.json())
      .catch((cause) => {
        throw new ExchangeError("offline", { cause });
      });
    return answer as { address?: string } & Partial<Denial>;
  }

  return {
    async spend(to, payer, { publics, proof }) {
      const request: SpendRequest = {
        to,
        payer: payer.address,
        publics: bytesToHex(publics),
        proof: bytesToHex(proof),
      };
      // One lost turn is one other person's note, about ten seconds.
      for (let left = 20; ; left--) {
        if ((await sequenceOf(payer.address)) === null) {
          // Nothing was sent yet, and the node answered just now: it is the relayer that is down.
          const { address = "" } = await ask("/").catch((cause) => {
            throw new ExchangeError("no-fees", { cause });
          });
          const sequence = await sequenceOf(address);
          if (sequence === null) throw new ExchangeError("no-fees");
          const until = Math.floor(Date.now() / 1000) + 120;
          request.opening = await payer.sign(
            openingOf(address, sequence, payer.address, until, passphrase).toXDR(),
          );
        } else delete request.opening;
        const { refusal } = await ask("/spend", JSON.stringify(request));
        if (!refusal) return;
        // Its sequence number moved on with somebody else's note: sign the opening again.
        if (refusal !== "busy" || !left) {
          throw new ExchangeError(refusal === "busy" || refusal === "yourself" ? "no-fees" : refusal);
        }
        await new Promise((go) => setTimeout(go, 1000));
      }
    },
    async pay(transactionXdr) {
      // A lost answer leaves open whether it was sent, and a new transaction could bet twice. This one
      // counts once however often it is sent.
      for (let lost = 0; lost < 4; lost++) {
        if (lost) await new Promise((go) => setTimeout(go, 1000));
        const { refusal } = await ask("/pay", transactionXdr).catch(() => ({ refusal: "offline" }) as Denial);
        if (refusal === "offline") continue;
        // After a lost answer it may be this very transaction that used the sequence number.
        if (!refusal || (refusal === "busy" && lost)) return "sent";
        if (refusal === "busy" || refusal === "yourself") return refusal;
        throw new ExchangeError(refusal);
      }
      throw new ExchangeError("unconfirmed");
    },
  };
}
