import { Link } from "react-router";
import { chance, type Market } from "../../exchange/exchange";
import { absoluteDate, relativeDate } from "../../ui/format";
import { Odds } from "../../ui/Odds/Odds";
import styles from "./MarketRow.module.css";
import { buyPrice, type Show } from "./markets";
import { PriceLink } from "./PriceLink";

const WHEN: Record<Show, string> = { open: "Closes", waiting: "Closed", resolved: "Closed" };

export function MarketRow({ market, status }: { market: Market; status: Show }) {
  const { id, question, closesAt, result, bestBid } = market;
  return (
    <li className={styles.row}>
      <div className={styles.about}>
        <h2 className={styles.question}>
          <Link to={`/m/${id}`}>{question}</Link>
        </h2>
        <p className={styles.when}>
          {WHEN[status]}{" "}
          <time dateTime={new Date(closesAt * 1000).toISOString()} title={absoluteDate(closesAt)}>
            {relativeDate(closesAt)}
          </time>
        </p>
      </div>
      {status === "open" && (
        <>
          <Odds chance={chance(bestBid)} />
          <div className={styles.prices}>
            <PriceLink id={id} side="yes" price={buyPrice(bestBid, "yes")} question={question} />
            <PriceLink id={id} side="no" price={buyPrice(bestBid, "no")} question={question} />
          </div>
        </>
      )}
      {status === "waiting" && <p className={styles.state}>Waiting for the admin's result</p>}
      {result && (
        <p className={`${styles.answer} ${styles[result]}`}>{result === "yes" ? "Yes won" : "No won"}</p>
      )}
    </li>
  );
}
