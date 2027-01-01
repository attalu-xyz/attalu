import { useId, useRef } from "react";
import { Link } from "react-router";
import { buttonClass } from "../../ui/Button/Button";
import { Ghost } from "./Ghost";
import { HoldingItem } from "./HoldingItem";
import type { Holding } from "./money";
import styles from "./Portfolio.module.css";

export function Holdings({ items }: { items: Holding[] }) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <section className={styles.section} aria-labelledby={id}>
      <h2 id={id} ref={heading} tabIndex={-1}>
        Tickets and orders
      </h2>
      {items.length ? (
        <table className={styles.table} aria-labelledby={id}>
          <thead>
            <tr>
              <th scope="col">Market</th>
              <th scope="col">Side and quantity</th>
              <th scope="col">Now</th>
              <th scope="col">Pays if it wins</th>
              <th scope="col">Action</th>
            </tr>
          </thead>
          {items.map((holding) => (
            <HoldingItem
              key={`${holding.hidden} ${holding.market.id}`}
              holding={holding}
              onCancelled={() => heading.current?.focus()}
            />
          ))}
        </table>
      ) : (
        <Ghost>
          <p>You hold no tickets and have no open orders here.</p>
          <Link to="/markets" className={buttonClass()}>
            See the markets
          </Link>
        </Ghost>
      )}
    </section>
  );
}
