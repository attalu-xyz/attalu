import { useState } from "react";
import { useSearchParams } from "react-router";
import { chance, type Market, other, type Side } from "../../exchange/exchange";
import { useBook, useIsAdmin, useTrades } from "../../session/queries";
import { absoluteDate, relativeDate } from "../../ui/format";
import { Notice } from "../../ui/Notice/Notice";
import { PageHeader } from "../../ui/PageHeader/PageHeader";
import { Book } from "./Book";
import { Chance } from "./Chance";
import { useDraft } from "./draft";
import { History } from "./History";
import type { Action } from "./money";
import { PhoneTicket } from "./PhoneTicket";
import { Resolve } from "./Resolve";
import { Rules } from "./Rules";
import styles from "./Screen.module.css";
import { Ticket } from "./Ticket";
import { useBet } from "./useBet";
import { usePhone } from "./usePhone";
import { SIDE } from "./words";
import { Yours } from "./Yours";

/** `at` is when the market was last read, in unix seconds. */
export function MarketView({ market, at }: { market: Market; at: number }) {
  const { id, result, closesAt } = market;
  const [params] = useSearchParams();
  const [draft, change] = useDraft(id, params.get("side"));
  const [sheet, setSheet] = useState(false);
  const bet = useBet(id, () => setSheet(false));
  const phone = usePhone();
  const admin = useIsAdmin();
  const trades = useTrades(id).data;
  const last = trades && (trades.at(-1)?.yesPrice ?? null);
  const books = { yes: useBook(id, "yes").data, no: useBook(id, "no").data };
  const ask = { yes: books.yes?.asks[0]?.price ?? null, no: books.no?.asks[0]?.price ?? null };
  const closed = at >= closesAt;

  const open = (side?: Side) => {
    if (side) change({ side, action: "buy" });
    setSheet(true);
  };
  const pick = (action: Action, price: number) => {
    change({ action, own: price });
    if (phone) setSheet(true);
    else document.getElementById("ticket")?.focus();
  };
  const ticket = (
    <Ticket
      marketId={id}
      draft={draft}
      change={change}
      bet={bet}
      title={phone ? undefined : <h2 id="ticket-title">Your order</h2>}
    />
  );

  return (
    <>
      <div className={styles.head}>
        <PageHeader
          title={market.question}
          lead={
            result
              ? `Resolved ${SIDE[result]}`
              : closed
                ? `Closed ${relativeDate(closesAt)}. Waiting for the admin's result.`
                : `Closes ${relativeDate(closesAt)}, ${absoluteDate(closesAt)}`
          }
        >
          {!result && (
            <Chance
              // Once closed, offers to buy pairs no longer count: only what was traded.
              chance={closed ? (last ?? null) : chance(market.bestBid)}
              last={last}
              ask={ask}
              loaded={!closed && !!books.yes && !!books.no}
            />
          )}
        </PageHeader>
      </div>
      <div className={`wrap ${styles.screen} ${result || phone ? styles.single : ""}`}>
        <div className={styles.column}>
          {result && (
            <Notice title={`${SIDE[result]} won`}>
              Each {SIDE[result]} ticket pays $1. {SIDE[other(result)]} tickets pay nothing.
            </Notice>
          )}
          {/* Once there is a result, claiming is what people come for. */}
          {result && <Yours market={market} />}
          {!result && closed && (
            <Notice title="Closed, waiting for the admin">
              No new pairs are made now. Only tickets that already exist can be bought and sold.
            </Notice>
          )}
          <Rules market={market} />
          {admin && closed && !result && <Resolve marketId={id} />}
          <History marketId={id} />
          {!result && (
            <Book marketId={id} side={draft.side} onSide={(side) => change({ side })} onPick={pick} />
          )}
          {!result && <Yours market={market} />}
        </div>
        {!result && !phone && (
          <aside id="ticket" tabIndex={-1} className={styles.aside} aria-labelledby="ticket-title">
            {ticket}
          </aside>
        )}
      </div>
      {!result && phone && (
        <PhoneTicket open={sheet} onOpen={open} onClose={() => setSheet(false)} ask={ask} pending={!!bet.run}>
          {ticket}
        </PhoneTicket>
      )}
    </>
  );
}
