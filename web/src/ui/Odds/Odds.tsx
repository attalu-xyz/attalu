import { percent } from "../format";
import styles from "./Odds.module.css";

interface Props {
  /** The chance of YES, 0 to 100; null when nobody has named a price yet. */
  chance: number | null;
  size?: "s" | "l";
  /** Which sides somebody sells now: a side nobody sells gets no percentage. */
  sold?: { yes: boolean; no: boolean };
}

export function Odds({ chance, size = "s", sold = { yes: true, no: true } }: Props) {
  if (chance === null) return <p className={styles.none}>No price yet</p>;
  const yes = Math.round(chance);
  return (
    <div className={`${styles.odds} ${styles[size]}`}>
      <p className={styles.sides}>
        <span className={styles.yes}>
          Yes <strong>{sold.yes ? percent(yes) : "–"}</strong>
        </span>
        <span className={styles.no}>
          No <strong>{sold.no ? percent(100 - yes) : "–"}</strong>
        </span>
      </p>
      <span className={styles.bar} aria-hidden="true">
        <span style={{ flexGrow: yes }} className={sold.yes ? "" : styles.unsold} />
        <span style={{ flexGrow: 100 - yes }} className={sold.no ? "" : styles.unsold} />
      </span>
    </div>
  );
}
