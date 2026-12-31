import { percent } from "../format";
import styles from "./Odds.module.css";

/** The chance of YES, 0 to 100; null when nobody has named a price yet. */
export function Odds({ chance, size = "s" }: { chance: number | null; size?: "s" | "l" }) {
  if (chance === null) return <p className={styles.none}>No price yet</p>;
  const yes = Math.round(chance);
  return (
    <div className={`${styles.odds} ${styles[size]}`}>
      <p className={styles.sides}>
        <span className={styles.yes}>
          Yes <strong>{percent(yes)}</strong>
        </span>
        <span className={styles.no}>
          No <strong>{percent(100 - yes)}</strong>
        </span>
      </p>
      <span className={styles.bar} aria-hidden="true">
        <span style={{ flexGrow: yes }} />
        <span style={{ flexGrow: 100 - yes }} />
      </span>
    </div>
  );
}
