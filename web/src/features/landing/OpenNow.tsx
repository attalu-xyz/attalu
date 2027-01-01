import { Link } from "react-router";
import { buyPrice, chance, isOpen, type Market, type Side } from "../../exchange/exchange";
import { useMarkets } from "../../session/queries";
import { explain } from "../../session/refusals";
import { Button, buttonClass } from "../../ui/Button/Button";
import { absoluteDate, relativeDate } from "../../ui/format";
import { MarketCard } from "../../ui/MarketCard/MarketCard";
import { Notice } from "../../ui/Notice/Notice";
import { PriceLink } from "../../ui/PriceLink/PriceLink";
import { Skeleton } from "../../ui/Skeleton/Skeleton";
import { Either } from "./Either";
import styles from "./Landing.module.css";
import { Section } from "./Section";

function Card({ id, question, closesAt, bestBid }: Market) {
  const buy = (side: Side) => {
    const price = buyPrice(bestBid, side);
    return price === null ? null : <PriceLink id={id} side={side} price={price} question={question} />;
  };
  return (
    <li>
      <MarketCard
        heading="h3"
        question={<Link to={`/m/${id}`}>{question}</Link>}
        when={
          <>
            Closes{" "}
            <time dateTime={new Date(closesAt * 1000).toISOString()} title={absoluteDate(closesAt)}>
              {relativeDate(closesAt)}
            </time>
          </>
        }
        odds={{ chance: chance(bestBid), yes: buy("yes"), no: buy("no") }}
      />
    </li>
  );
}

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
          {open.map((market) => (
            <Card key={market.id} {...market} />
          ))}
        </ul>
      )}
    </Section>
  );
}
