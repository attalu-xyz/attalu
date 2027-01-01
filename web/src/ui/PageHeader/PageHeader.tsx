import { type ReactNode, useEffect } from "react";
import { BRAND } from "../brand";
import styles from "./PageHeader.module.css";

interface Props {
  /** The h1 of the screen. Render it even while loading: focus lands on it after navigation. */
  title: string;
  lead?: ReactNode;
  children?: ReactNode;
}

/** The top of every screen: the dusty noon sky, which private mode turns into the moon's shadow. */
export function PageHeader({ title, lead, children }: Props) {
  // Here, not in the shell: a title that arrives with the data (a market's question) reaches the tab too.
  useEffect(() => {
    document.title = `${title} · ${BRAND}`;
  }, [title]);
  return (
    <div className={styles.field}>
      <div className={`wrap ${styles.inner}`}>
        <h1 tabIndex={-1}>{title}</h1>
        {lead && <p className={styles.lead}>{lead}</p>}
        {children && <div className={styles.actions}>{children}</div>}
      </div>
    </div>
  );
}
