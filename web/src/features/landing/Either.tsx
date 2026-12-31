import type { ReactNode } from "react";
import { useMode } from "../../mode/ModeProvider";
import styles from "./Either.module.css";

/** What the page says by day or by night. Both take the room of the longer one, so a flip moves nothing. */
export function Either({ day, night }: { day: ReactNode; night: ReactNode }) {
  const { mode } = useMode();
  return (
    <span className={styles.either}>
      <span className={mode === "public" ? undefined : styles.away}>{day}</span>
      <span className={mode === "private" ? undefined : styles.away}>{night}</span>
    </span>
  );
}
