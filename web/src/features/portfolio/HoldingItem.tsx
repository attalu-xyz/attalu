import { Link } from "react-router";
import { cents, dollars, relativeDate } from "../../ui/format";
import { Who } from "../../ui/Who/Who";
import type { Holding, Line } from "./money";
import { OrderRow } from "./OrderRow";
import styles from "./Portfolio.module.css";

function status({ result, closesAt }: Holding["market"]) {
  if (result) return `Resolved ${result.toUpperCase()}.`;
  if (closesAt * 1000 <= Date.now()) return "Closed, waiting for the admin's result.";
  return `Closes ${relativeDate(closesAt)}.`;
}

function LineRow({ line, resolved }: { line: Line; resolved: boolean }) {
  const name = line.side.toUpperCase();
  return (
    <li className={styles.line}>
      <strong className={`${styles.tickets} ${styles[line.side]}`}>
        {line.qty} {name}
      </strong>
      {resolved ? (
        <span>Lost. These tickets pay nothing.</span>
      ) : (
        <>
          <span>
            {line.sellsFor === null || line.bid === null
              ? "Nobody is buying these right now."
              : `Sells now for ${dollars(line.sellsFor)} at ${cents(line.bid)}.`}
          </span>
          <span className={styles.soft}>
            Pays {dollars(line.paysIfRight)} if {name} wins.
          </span>
        </>
      )}
    </li>
  );
}

/** One market: what is held there and which orders are still resting. */
export function HoldingItem({ holding, onCancelled }: { holding: Holding; onCancelled: () => void }) {
  const { market, hidden, lines, orders, onAddress } = holding;
  return (
    <li className={styles.holding}>
      <h3>
        <Link to={`/m/${market.id}`} className={styles.question}>
          {market.question}
        </Link>
      </h3>
      <p className={styles.soft}>{status(market)}</p>
      {hidden && (
        <p className={styles.soft}>
          Hidden account <Who address={hidden} />
          {onAddress > 0n && ` has ${dollars(onAddress)} on its address, usable for bets in this market.`}
        </p>
      )}
      {(lines.length > 0 || orders.length > 0) && (
        <ul className={styles.list}>
          {lines.map((line) => (
            <LineRow key={line.side} line={line} resolved={market.result !== null} />
          ))}
          {orders.map((order) => (
            <OrderRow key={order.id} order={order} onCancelled={onCancelled} />
          ))}
        </ul>
      )}
    </li>
  );
}
