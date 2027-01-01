import type { ReactNode } from "react";
import styles from "./Figure.module.css";

/** A large number with the words that say what it counts under it. */
export function Figure({ value, children }: { value: ReactNode; children: ReactNode }) {
  return (
    <p className={styles.figure}>
      <strong className={styles.value}>{value}</strong> <span className={styles.label}>{children}</span>
    </p>
  );
}
