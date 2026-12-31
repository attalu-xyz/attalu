import { Notice } from "../../ui/Notice/Notice";
import { crowdReading } from "./reading";
import styles from "./Vault.module.css";

/** How well one hides, and what is not hidden at all. */
export function Crowd({ deposits }: { deposits: number }) {
  const reading = crowdReading(deposits);
  return (
    <aside className={styles.block} aria-labelledby="crowd">
      <h2 id="crowd">The crowd</h2>
      <p>
        <strong className={styles.figure}>{deposits.toLocaleString("en-US")}</strong>{" "}
        {deposits === 1 ? "deposit" : "deposits"} to hide among
      </p>
      <Notice kind={reading.weak ? "warning" : "info"} title={reading.title}>
        {reading.words}
      </Notice>
      <h3>What stays visible</h3>
      <ul className={styles.facts}>
        <li>The size, price and time of every bet.</li>
        <li>That your wallet deposited, and how much.</li>
        <li>Betting right after depositing makes it easy to guess that it was you.</li>
        <li>The code has not been audited. Test money only.</li>
      </ul>
    </aside>
  );
}
