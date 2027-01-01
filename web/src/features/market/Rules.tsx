import type { Market } from "../../exchange/exchange";
import { absoluteDate } from "../../ui/format";
import { Who } from "../../ui/Who/Who";
import styles from "./Screen.module.css";

export function Rules({ market }: { market: Market }) {
  return (
    <section aria-labelledby="rules">
      <h2 id="rules">Rules</h2>
      <p className={styles.rules}>{market.rules}</p>
      {/* Rules written in the app say so themselves. */}
      {!market.rules.includes("NO wins") && <p>In every other case NO wins.</p>}
      <dl className={styles.facts}>
        <dt>Source</dt>
        <dd>{market.source}</dd>
        <dt>Closes</dt>
        <dd>{absoluteDate(market.closesAt)}</dd>
        <dt>Resolved by</dt>
        <dd>The admin, a person</dd>
        <dt>Opened by</dt>
        <dd>
          <Who address={market.creator} />
        </dd>
      </dl>
    </section>
  );
}
