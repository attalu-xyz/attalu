import type { ReactNode } from "react";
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
  /** The card's heading; the phone's sheet has its own. */
  title?: ReactNode;
}

export function Ticket({ marketId, draft, change, bet, title }: Props) {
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
      <div className={styles.ticket}>
        {title}
        <LoadFailure
          failed={books[side].isError || account.isError || vault.isError}
          onRetry={() => Promise.all([books[side].refetch(), account.refetch(), hidden && vault.refetch()])}
          what="the prices"
        />
      </div>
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

  const tile = (value: Side, label: string) => {
    const ask = books[value].data?.asks[0];
    return {
      value,
      label,
      note: ask ? cents(ask.price) : books[value].data ? "No sellers yet" : undefined,
      name: ask ? `${label} ${cents(ask.price)}` : label,
    };
  };

  return (
    <div className={styles.ticket}>
      <div className={styles.head}>
        {title}
        <Segmented
          look="tabs"
          label="Buy or sell"
          value={action}
          onChange={(value) => change({ action: value })}
          options={[
            { value: "buy", label: "Buy" },
            { value: "sell", label: "Sell" },
          ]}
        />
      </div>
      <Segmented
        look="tiles"
        label="Side"
        value={side}
        onChange={(value) => change({ side: value })}
        options={[tile("yes", "Yes"), tile("no", "No")]}
      />

      {!buying && owned === 0 ? (
        <p>You have no {SIDE[side]} tickets here to sell.</p>
      ) : (
        <>
          {/* One field for both units, so the switch inside it keeps the keyboard's place. */}
          <StepInput
            label={byDollars ? "Amount" : "Tickets"}
            prefix={byDollars ? "$" : undefined}
            value={byDollars ? draft.dollars : buying ? draft.tickets : qty}
            onChange={(n) => change(byDollars ? { dollars: n } : { tickets: n })}
            min={1}
            max={byDollars ? 100_000 : buying ? MAX_TICKETS : owned}
            hint={
              byDollars
                ? priced
                  ? qty
                    ? `Buys ${tickets(qty)}, whole tickets only.`
                    : "Not enough for one ticket."
                  : undefined
                : buying
                  ? "Each pays $1 if its side wins."
                  : `You have ${tickets(owned)}.`
            }
            unit={
              buying && (
                <Segmented
                  look="unit"
                  label="Amount in"
                  value={unit}
                  onChange={(value) => change({ unit: value })}
                  options={[
                    { value: "dollars", label: "Dollars" },
                    { value: "tickets", label: "Tickets" },
                  ]}
                />
              )
            }
          />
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
