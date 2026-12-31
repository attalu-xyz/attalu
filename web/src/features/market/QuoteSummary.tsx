import { other, type Side } from "../../exchange/exchange";
import { cents, dollars } from "../../ui/format";
import { Notice } from "../../ui/Notice/Notice";
import { type Action, payout, type Quote, setAside } from "./money";
import styles from "./Ticket.module.css";
import { SIDE, tickets } from "./words";

const average = (q: Quote) => (q.average === null ? "" : cents(Math.round(q.average * 10) / 10));

/** Everything a person should know before signing. */
export function QuoteSummary({ q, action, side }: { q: Quote; action: Action; side: Side }) {
  const buying = action === "buy";
  const total = q.now + q.later;
  return (
    <>
      <dl className={styles.summary}>
        <div className={styles.main}>
          <dt>{buying ? "You pay" : "You get now"}</dt>
          <dd>{dollars(buying ? total : q.now)}</dd>
        </div>
        {buying ? (
          <>
            <div>
              <dt>You get if {SIDE[side]} wins</dt>
              <dd>{dollars(payout(q.qty))}</dd>
            </div>
            <div>
              <dt>If {SIDE[other(side)]} wins, you lose</dt>
              <dd>{dollars(total)}</dd>
            </div>
          </>
        ) : (
          <>
            <div>
              <dt>Waiting for a buyer</dt>
              <dd>{dollars(q.later)}</dd>
            </div>
            <div>
              <dt>You give up, if {SIDE[side]} wins</dt>
              <dd>{dollars(payout(q.qty))}</dd>
            </div>
          </>
        )}
        <div>
          <dt>Matches now</dt>
          <dd>{q.matched ? `${tickets(q.matched)} at ${average(q)} each` : "Nothing yet"}</dd>
        </div>
        <div>
          <dt>Waits in the book</dt>
          <dd>{q.waiting ? `${tickets(q.waiting)} at ${cents(q.limit)}` : "Nothing"}</dd>
        </div>
      </dl>
      {q.far && q.best !== null && q.worst !== null && (
        <Notice kind="warning" title={`This order reaches ${cents(q.worst)}`}>
          The shown price is {cents(q.best)}, but only part of your order gets it. A smaller order or your own
          price costs less.
        </Notice>
      )}
      {buying && setAside(q) > total && (
        <p className={styles.fine}>
          Signing takes {dollars(setAside(q))}, everything at {cents(q.limit)}. The{" "}
          {dollars(setAside(q) - total)} not spent comes straight back to your balance in the market.
        </p>
      )}
      {q.waiting > 0 && (
        <p className={styles.fine}>
          Waiting tickets {buying ? "are paid for now and are yours only if" : "are held until"} somebody
          takes them. You can cancel any time.
        </p>
      )}
    </>
  );
}
