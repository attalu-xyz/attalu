import { useSyncExternalStore } from "react";
import { CheckIcon, CrossIcon, WarningIcon } from "../icons";
import styles from "./Toaster.module.css";
import { current, dismiss, subscribe } from "./toast";

/** Rendered once by the shell. Say things with `toast()`. */
export function Toaster() {
  const toasts = useSyncExternalStore(subscribe, current);
  return (
    <div className={styles.toaster} aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={styles.toast}>
          {t.kind === "done" ? <CheckIcon /> : <WarningIcon />}
          <span>{t.text}</span>
          <button type="button" className={styles.close} aria-label="Dismiss" onClick={() => dismiss(t.id)}>
            <CrossIcon />
          </button>
        </div>
      ))}
    </div>
  );
}
