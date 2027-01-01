import type { Book, Level, Side } from "../../exchange/exchange";
import { cents } from "../../ui/format";
import type { Action } from "./money";
import styles from "./OrderBook.module.css";
import { SIDE, tickets } from "./words";

/** Levels shown on each half. */
const SHOWN = 8;

interface Props {
  book: Book;
  side: Side;
  onPick: (action: Action, price: number) => void;
}

/** From one side's view. Tapping a price takes it into the ticket. */
export function OrderBook({ book, side, onPick }: Props) {
  const most = Math.max(1, ...book.bids.map((l) => l.qty), ...book.asks.map((l) => l.qty));
  const [ask, bid] = [book.asks[0], book.bids[0]];
  const half = (levels: Level[], action: Action, label: string) => (
    <ol className={styles[action]} aria-label={label}>
      {levels.map((level) => (
        <li key={level.price}>
          <button
            type="button"
            className={styles.level}
            onClick={() => onPick(action, level.price)}
            aria-label={`${action === "buy" ? "Buy" : "Sell"} ${SIDE[side]} at ${cents(level.price)}, ${tickets(level.qty)} ${action === "buy" ? "offered" : "wanted"}`}
          >
            <span className={styles.depth} style={{ width: `${(level.qty / most) * 100}%` }} />
            <span className={styles.price}>{cents(level.price)}</span>
            <span>{tickets(level.qty)}</span>
          </button>
        </li>
      ))}
    </ol>
  );
  return (
    <div className={`${styles.book} ${styles[side]}`}>
      <h3>To buy from</h3>
      {ask ? (
        // Highest first, so the best price sits against the spread.
        half(book.asks.slice(0, SHOWN).reverse(), "buy", `Offers to sell ${SIDE[side]}`)
      ) : (
        <p>Nobody is selling {SIDE[side]}.</p>
      )}
      <p className={styles.spread}>
        {ask && bid ? `Spread ${cents(ask.price - bid.price)}` : "No spread until both sides have a price"}
      </p>
      <h3>To sell to</h3>
      {bid ? (
        half(book.bids.slice(0, SHOWN), "sell", `Offers to buy ${SIDE[side]}`)
      ) : (
        <p>Nobody is buying {SIDE[side]}.</p>
      )}
    </div>
  );
}
