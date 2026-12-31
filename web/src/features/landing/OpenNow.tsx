import { Link } from "react-router";
import { chance, isOpen } from "../../exchange/exchange";
import { useMarkets } from "../../session/queries";
import { explain } from "../../session/refusals";
import { Button } from "../../ui/Button/Button";
import { absoluteDate, relativeDate } from "../../ui/format";
import { Notice } from "../../ui/Notice/Notice";
import { Odds } from "../../ui/Odds/Odds";
import { Skeleton } from "../../ui/Skeleton/Skeleton";
import { Either } from "./Either";
import styles from "./Landing.module.css";

export function OpenNow() {
  const { data, error, dataUpdatedAt, refetch } = useMarkets();
  // The time of the last fetch, as on the markets screen.
  const open = data?.filter((market) => isOpen(market, dataUpdatedAt / 1000)).slice(0, 3);
  return (
    <section className={`wrap ${styles.section}`} aria-labelledby="open">
      <div className={styles.text}>
        <h2 id="open">Open now</h2>
        <p>
          <Either
            day="A bet on any of these shows your wallet."
            night="A bet on any of these does not show your wallet."
          />
        </p>
      </div>
      {error && (
        <Notice
          kind="problem"
          title="The markets could not be loaded"
          action={
            <Button variant="quiet" onClick={() => refetch()}>
              Try again
            </Button>
          }
        >
          {explain(error)}
        </Notice>
      )}
      {!open && !error && <Skeleton />}
      {open?.length === 0 && (
        <p>
          No market is open right now.{" "}
          <Link to="/new" className={styles.link}>
            Open a market
          </Link>
        </p>
      )}
      {!!open?.length && (
        <ul className={styles.markets}>
          {open.map(({ id, question, closesAt, bestBid }) => (
            <li key={id}>
              <div>
                <h3>
                  <Link to={`/m/${id}`}>{question}</Link>
                </h3>
                <p className={styles.note}>
                  Closes{" "}
                  <time dateTime={new Date(closesAt * 1000).toISOString()} title={absoluteDate(closesAt)}>
                    {relativeDate(closesAt)}
                  </time>
                </p>
              </div>
              <Odds chance={chance(bestBid)} />
            </li>
          ))}
        </ul>
      )}
      <Link to="/markets" className={styles.link}>
        See all markets
      </Link>
    </section>
  );
}
