import { DOLLAR, type Order, type Side } from "../../exchange/exchange";
import { useAccount, useBook, useVault } from "../../session/queries";
import { useSession } from "../../session/useSession";
import { cents } from "../../ui/format";
import { Segmented } from "../../ui/Segmented/Segmented";
import { StepInput } from "../../ui/StepInput/StepInput";
import type { Change, Draft } from "./draft";
import { LoadFailure } from "./LoadFailure";
import { facing, holdings, MAX_TICKETS, quote, ticketsFor } from "./money";
import { PlaceOrder } from "./PlaceOrder";
import { PriceField } from "./PriceField";
import { PrivacyNote } from "./PrivacyNote";
import { QuoteSummary } from "./QuoteSummary";
import styles from "./Ticket.module.css";
import type { Bet } from "./useBet";
import { SIDE, tickets } from "./words";

interface Props {
  marketId: number;
  draft: Draft;
  change: Change;
  bet: Bet;
}

export function Ticket({ marketId, draft, change, bet }: Props) {
  const { side, action, unit, own } = draft;
  const { mode } = useSession();
  const hidden = mode === "private";
  const books = { yes: useBook(marketId, "yes"), no: useBook(marketId, "no") };
  const account = useAccount(marketId);
  // A public bet needs no notes, and asking about them would show the node who holds them.
  const vault = useVault(hidden);

  const book = books[side].data;
  if (!book || account.data === undefined || (hidden && !vault.data)) {
    return (
      <LoadFailure
        failed={books[side].isError || account.isError || vault.isError}
        onRetry={() => Promise.all([books[side].refetch(), account.refetch(), hidden && vault.refetch()])}
        what="the prices"
      />
    );
  }

  const buying = action === "buy";
  const owned = account.data ? holdings(account.data, marketId).tickets[side] : 0;
  const byDollars = buying && unit === "dollars";
  const qty = byDollars
    ? ticketsFor(book, BigInt(draft.dollars) * DOLLAR, own)
    : buying
      ? draft.tickets
      : Math.min(draft.tickets, owned);
  const priced = own !== null || facing(book, action).length > 0;
  const q = quote(book, action, qty, own);
  const order: Order | null = q && { side, action, qty, price: q.limit };

  const smaller = () => {
    const next = Math.floor((bet.run?.order.qty ?? 0) / 2);
    change({ unit: "tickets", tickets: next });
    bet.drop();
  };
  const price = (s: Side) => {
    const ask = books[s].data?.asks[0];
    return ask ? ` ${cents(ask.price)}` : "";
  };

  return (
    <div className={styles.ticket}>
      <div className={styles.choices}>
        <Segmented
          label="Side"
          value={side}
          onChange={(value) => change({ side: value })}
          options={[
            { value: "yes", label: `Yes${price("yes")}` },
            { value: "no", label: `No${price("no")}` },
          ]}
        />
        <Segmented
          label="Buy or sell"
          value={action}
          onChange={(value) => change({ action: value })}
          options={[
            { value: "buy", label: "Buy" },
            { value: "sell", label: "Sell" },
          ]}
        />
      </div>

      {!buying && owned === 0 ? (
        <p>You have no {SIDE[side]} tickets here to sell.</p>
      ) : (
        <>
          {buying && (
            <Segmented
              label="Amount in"
              value={unit}
              onChange={(value) => change({ unit: value })}
              options={[
                { value: "dollars", label: "Dollars" },
                { value: "tickets", label: "Tickets" },
              ]}
            />
          )}
          {byDollars ? (
            <StepInput
              label="Amount"
              prefix="$"
              value={draft.dollars}
              onChange={(dollars) => change({ dollars })}
              min={1}
              max={100_000}
              hint={
                priced
                  ? qty
                    ? `Buys ${tickets(qty)}, whole tickets only.`
                    : "Not enough for one ticket."
                  : undefined
              }
            />
          ) : (
            <StepInput
              label="Tickets"
              value={buying ? draft.tickets : qty}
              onChange={(n) => change({ tickets: n })}
              min={1}
              max={buying ? MAX_TICKETS : owned}
              hint={buying ? "Each pays $1 if its side wins." : `You have ${tickets(owned)}.`}
            />
          )}
          <PriceField
            own={own}
            best={facing(book, action)[0]?.price ?? null}
            onChange={(p) => change({ own: p })}
          />
          {q && <QuoteSummary q={q} action={action} side={side} />}
          {!q && own === null && facing(book, action).length === 0 && (
            <p>
              There is nobody to {buying ? "buy from" : "sell to"} yet. Set your price and your order will
              wait for somebody.
            </p>
          )}
        </>
      )}

      <PlaceOrder
        order={order}
        quote={q}
        account={account.data}
        vault={vault.data ?? { notes: 0, saved: false }}
        bet={bet}
        onSmaller={smaller}
      />

      {hidden && vault.data ? (
        <PrivacyNote crowd={vault.data.crowd} />
      ) : (
        <p className={styles.fine}>
          This {action === "buy" ? "bet" : "sale"} shows your wallet address to all.
        </p>
      )}
    </div>
  );
}
