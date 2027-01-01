import type { ReactNode } from "react";
import { Link } from "react-router";
import { CENT, type Market } from "../../exchange/exchange";
import { buttonClass } from "../../ui/Button/Button";
import { cents, dollars, relativeDate } from "../../ui/format";
import { Who } from "../../ui/Who/Who";
import type { Holding, Line } from "./money";
import { OrderRow } from "./OrderRow";
import styles from "./Portfolio.module.css";

const isOpen = ({ result, closesAt }: Market) => !result && closesAt * 1000 > Date.now();

function status(market: Market) {
  if (market.result) return `Resolved ${market.result.toUpperCase()}.`;
  if (!isOpen(market)) return "Closed, waiting for the admin's result.";
  return `Closes ${relativeDate(market.closesAt)}.`;
}

function LineCells({ line, market }: { line: Line; market: Market }) {
  const lost = market.result !== null;
  return (
    <>
      <td>
        <strong className={`${styles.tickets} ${styles[line.side]}`}>
          {line.qty} {line.side.toUpperCase()}
        </strong>
      </td>
      <td data-label="Now">
        {lost ? (
          "Lost"
        ) : line.bid === null ? (
          <span className={styles.soft}>No buyers now</span>
        ) : (
          <>
            {dollars(BigInt(line.qty * line.bid) * CENT)}
            <span className={styles.small}>best offer {cents(line.bid)} a ticket</span>
          </>
        )}
      </td>
      <td data-label="Pays if it wins">{dollars(line.paysIfRight)}</td>
      <td>
        {isOpen(market) && (
          <Link to={`/m/${market.id}`} className={`${buttonClass("quiet")} ${styles.act}`}>
            Trade<span className="visually-hidden">: {market.question}</span>
          </Link>
        )}
      </td>
    </>
  );
}

/** One market's rows: what is held there and which orders are still resting. */
export function HoldingItem({ holding, onCancelled }: { holding: Holding; onCancelled: () => void }) {
  const { market, hidden, lines, orders, onAddress } = holding;
  const count = lines.length + orders.length;
  const name = (
    <th scope="rowgroup" rowSpan={count || 1} className={styles.market}>
      <h3>
        <Link to={`/m/${market.id}`} className={styles.question}>
          {market.question}
        </Link>
      </h3>
      <span className={styles.small}>{status(market)}</span>
      {hidden && (
        <span className={styles.small}>
          Hidden account <Who address={hidden} />
          {onAddress > 0n && ` has ${dollars(onAddress)} on its address, usable for bets in this market.`}
        </span>
      )}
    </th>
  );
  /** The market's name stands beside its first row only. */
  const first = (i: number): ReactNode => (i === 0 ? name : null);
  return (
    <tbody>
      {lines.map((line, i) => (
        <tr key={line.side}>
          {first(i)}
          <LineCells line={line} market={market} />
        </tr>
      ))}
      {orders.map((order, i) => (
        <OrderRow key={order.id} order={order} onCancelled={onCancelled}>
          {first(lines.length + i)}
        </OrderRow>
      ))}
      {!count && (
        <tr>
          {name}
          <td colSpan={4} className={styles.soft}>
            No tickets or open orders.
          </td>
        </tr>
      )}
    </tbody>
  );
}
