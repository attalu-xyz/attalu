import { useId, useRef } from "react";
import { Link } from "react-router";
import type { Usd } from "../../exchange/exchange";
import { buttonClass } from "../../ui/Button/Button";
import { dollars } from "../../ui/format";
import { HoldingItem } from "./HoldingItem";
import type { Holding } from "./money";
import styles from "./Portfolio.module.css";

export function Holdings({ items, inWallet }: { items: Holding[]; inWallet?: Usd }) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <section className={styles.section} aria-labelledby={id}>
      <h2 id={id} ref={heading} tabIndex={-1}>
        Tickets and orders
      </h2>
      {inWallet !== undefined && <p className={styles.soft}>{dollars(inWallet)} in your wallet.</p>}
      {items.length ? (
        <ul className={styles.list}>
          {items.map((holding) => (
            <HoldingItem
              key={`${holding.hidden} ${holding.market.id}`}
              holding={holding}
              onCancelled={() => heading.current?.focus()}
            />
          ))}
        </ul>
      ) : (
        <div className={styles.none}>
          <p>You hold no tickets and have no open orders here.</p>
          <Link to="/markets" className={buttonClass()}>
            See the markets
          </Link>
        </div>
      )}
    </section>
  );
}
