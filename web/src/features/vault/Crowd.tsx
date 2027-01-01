import { Figure } from "../../ui/Figure/Figure";
import { Notice } from "../../ui/Notice/Notice";
import { crowdReading } from "./reading";
import styles from "./Vault.module.css";

/** How well one hides, and what is not hidden at all. */
export function Crowd({ deposits }: { deposits: number }) {
  const reading = crowdReading(deposits);
  return (
    <aside className={styles.crowd} aria-labelledby="crowd">
      <div className={styles.block}>
        <h2 id="crowd">The crowd</h2>
        <Figure value={deposits.toLocaleString("en-US")}>
          {deposits === 1 ? "deposit" : "deposits"} ever made, yours and spent ones included
        </Figure>
      </div>
      <Notice kind={reading.weak ? "warning" : "info"} title={reading.title}>
        {reading.words}
      </Notice>
      <div className={styles.block}>
        <h3>What stays visible</h3>
        <ul className={styles.facts}>
          <li>The size, price and time of every bet.</li>
          <li>That your wallet deposited, and how much.</li>
          <li>Betting right after depositing makes it easy to guess that it was you.</li>
        </ul>
      </div>
    </aside>
  );
}
