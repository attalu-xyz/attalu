import { Link } from "react-router";
import { chance, isOpen } from "../../exchange/exchange";
import { useMarkets } from "../../session/queries";
import { explain } from "../../session/refusals";
import { Button, buttonClass } from "../../ui/Button/Button";
import { absoluteDate, relativeDate } from "../../ui/format";
import { Notice } from "../../ui/Notice/Notice";
import { Odds } from "../../ui/Odds/Odds";
import { Skeleton } from "../../ui/Skeleton/Skeleton";
import { Either } from "./Either";
import styles from "./Landing.module.css";
import { Section } from "./Section";

export function OpenNow() {
  const { data, error, dataUpdatedAt, refetch } = useMarkets();
  // The time of the last fetch, as on the markets screen. A market about to close is no invitation.
  const open = data?.filter((market) => isOpen(market, dataUpdatedAt / 1000 + 3600)).slice(0, 3);
  return (
    <Section
      id="open"
      band="raised"
      eyebrow="Live markets"
      title="Open now"
      lede={
        <Either
          day="A bet on any of these shows your wallet."
          night="A bet on any of these does not show your wallet."
        />
      }
      action={
        <Link to="/markets" className={buttonClass("quiet")}>
          See all markets
        </Link>
      }
    >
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
          No market stays open for more than an hour.{" "}
          <Link to="/new" className={styles.link}>
            Open a market
          </Link>
        </p>
      )}
      {!!open?.length && (
        <ul className={styles.markets}>
          {open.map(({ id, question, closesAt, bestBid }) => (
            <li key={id}>
              <h3>
                {/* Its ::after covers the card, so the whole card is the link and the name stays the question. */}
                <Link to={`/m/${id}`}>{question}</Link>
              </h3>
              <Odds chance={chance(bestBid)} />
              <p className={styles.note}>
                Closes{" "}
                <time dateTime={new Date(closesAt * 1000).toISOString()} title={absoluteDate(closesAt)}>
                  {relativeDate(closesAt)}
                </time>
              </p>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
