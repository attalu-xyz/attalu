import { Link } from "react-router";
import { buyPrice, chance, type Market, type Side } from "../../exchange/exchange";
import { absoluteDate, relativeDate } from "../../ui/format";
import { MarketCard } from "../../ui/MarketCard/MarketCard";
import { PriceLink } from "../../ui/PriceLink/PriceLink";
import styles from "./MarketRow.module.css";
import type { Show } from "./markets";

const WHEN: Record<Show, string> = { open: "Closes", waiting: "Closed", resolved: "Closed" };

export function MarketRow({ market, status }: { market: Market; status: Show }) {
  const { id, question, closesAt, result, bestBid } = market;
  const buy = (side: Side) => {
    const price = buyPrice(bestBid, side);
    return price === null ? null : <PriceLink id={id} side={side} price={price} question={question} />;
  };
  return (
    <li>
      <MarketCard
        heading="h2"
        question={<Link to={`/m/${id}`}>{question}</Link>}
        when={
          <>
            {WHEN[status]}{" "}
            <time dateTime={new Date(closesAt * 1000).toISOString()} title={absoluteDate(closesAt)}>
              {relativeDate(closesAt)}
            </time>
          </>
        }
        odds={status === "open" ? { chance: chance(bestBid), yes: buy("yes"), no: buy("no") } : undefined}
      >
        {status === "waiting" && <p className={styles.state}>Waiting for the admin's result</p>}
        {result && (
          <p className={`${styles.answer} ${styles[result]}`}>{result === "yes" ? "Yes won" : "No won"}</p>
        )}
      </MarketCard>
    </li>
  );
}
