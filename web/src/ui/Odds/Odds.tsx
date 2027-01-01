import { percent } from "../format";
import styles from "./Odds.module.css";

interface Props {
  /** The chance of YES, 0 to 100; null when nobody has named a price yet. */
  chance: number | null;
  size?: "s" | "l";
  /**
   * Which sides somebody sells now. The two percentages are one number, so a price on either side names
   * both; only when nobody sells either side are they left out, as in the preview of a new market.
   */
  sold?: { yes: boolean; no: boolean };
}

export function Odds({ chance, size = "s", sold = { yes: true, no: true } }: Props) {
  if (chance === null) return <p className={styles.none}>No price yet</p>;
  const yes = Math.round(chance);
  const priced = sold.yes || sold.no;
  return (
    <div className={`${styles.odds} ${styles[size]}`}>
      <p className={styles.sides}>
        <span className={styles.yes}>
          Yes <strong>{priced ? percent(yes) : "–"}</strong>
        </span>
        <span className={styles.no}>
          No <strong>{priced ? percent(100 - yes) : "–"}</strong>
        </span>
      </p>
      <span className={styles.bar} aria-hidden="true">
        <span style={{ flexGrow: yes }} className={priced ? "" : styles.unsold} />
        <span style={{ flexGrow: 100 - yes }} className={priced ? "" : styles.unsold} />
      </span>
    </div>
  );
}
