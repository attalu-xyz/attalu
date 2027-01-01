import type { Market } from "../../exchange/exchange";
import { useResolution } from "../../session/queries";
import { absoluteDate } from "../../ui/format";
import { Who } from "../../ui/Who/Who";
import styles from "./Screen.module.css";
import { condition } from "./words";

export function Rules({ market }: { market: Market }) {
  const target = useResolution(market.id).data?.target;
  return (
    <section aria-labelledby="rules">
      <h2 id="rules">Rules</h2>
      {target && (
        <p>
          <strong>YES wins if {condition(target)}.</strong> This is what the contract checks, whatever the
          question and the text below say.
        </p>
      )}
      <p className={styles.rules}>{market.rules}</p>
      {/* Rules written in the app say so themselves. */}
      {!market.rules.includes("NO wins") && <p>In every other case NO wins.</p>}
      <dl className={styles.facts}>
        <dt>Source</dt>
        <dd>{market.source}</dd>
        <dt>Closes</dt>
        <dd>{absoluteDate(market.closesAt)}</dd>
        <dt>Resolved by</dt>
        <dd>
          {target
            ? "The mean price of three oracles: Reflector, RedStone and Chainlink"
            : "Anyone who answers with a bond; whoever disagrees doubles it"}
        </dd>
        <dt>Opened by</dt>
        <dd>
          <Who address={market.creator} />
        </dd>
      </dl>
    </section>
  );
}
