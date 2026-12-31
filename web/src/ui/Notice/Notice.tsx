import type { ReactNode } from "react";
import { InfoIcon, WarningIcon } from "../icons";
import styles from "./Notice.module.css";

interface Props {
  kind?: "info" | "warning" | "problem";
  title?: string;
  children: ReactNode;
  /** What to do next, usually a Button. */
  action?: ReactNode;
}

export function Notice({ kind = "info", title, children, action }: Props) {
  return (
    <div className={`${styles.notice} ${styles[kind]}`} role={kind === "problem" ? "alert" : undefined}>
      {kind === "info" ? <InfoIcon /> : <WarningIcon />}
      <div className={styles.body}>
        {title && <strong>{title}</strong>}
        <div>{children}</div>
        {action && <div className={styles.action}>{action}</div>}
      </div>
    </div>
  );
}
