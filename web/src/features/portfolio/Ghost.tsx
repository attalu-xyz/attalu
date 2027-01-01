import type { ReactNode } from "react";
import styles from "./Portfolio.module.css";

const COLUMNS = ["Market", "Side and quantity", "Now", "Pays if it wins"];

/** An empty table's outline behind what to do about it. */
export function Ghost({ children }: { children: ReactNode }) {
  return (
    <div className={styles.ghost}>
      <div className={styles.outline} aria-hidden="true">
        {[COLUMNS, [], [], [], []].map((row, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: identical placeholders
          <div key={i} className={styles.outlineRow}>
            {COLUMNS.map((column) => (
              <span key={column}>{row.length ? column : <i />}</span>
            ))}
          </div>
        ))}
      </div>
      <div className={styles.prompt}>{children}</div>
    </div>
  );
}
