import type { Trade } from "../../exchange/exchange";
import { absoluteDate, percent } from "../../ui/format";
import styles from "./TradeTable.module.css";

export function TradeTable({ trades }: { trades: Trade[] }) {
  return (
    <details className={styles.details}>
      <summary>All trades as a table</summary>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling box must be reachable by keyboard */}
      <section className={styles.scroll} tabIndex={0} aria-label="Trades">
        <table>
          <thead>
            <tr>
              <th scope="col">Time</th>
              <th scope="col">Chance of YES</th>
              <th scope="col">Tickets</th>
            </tr>
          </thead>
          <tbody>
            {[...trades].reverse().map((t, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: trades have no id and only ever get added
              <tr key={trades.length - i}>
                <td>{absoluteDate(t.at)}</td>
                <td>{percent(t.yesPrice)}</td>
                <td>{t.qty}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </details>
  );
}
