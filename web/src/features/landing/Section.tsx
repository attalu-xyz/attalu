import type { ReactNode } from "react";
import styles from "./Landing.module.css";

interface Props {
  id: string;
  eyebrow: string;
  title: string;
  lede: ReactNode;
  /** Sits beside the heading. */
  action?: ReactNode;
  /** The band behind the section. */
  band?: "raised" | "night";
  children: ReactNode;
}

/** The one pattern of the page below the hero: eyebrow, heading, lede, content. */
export function Section({ id, eyebrow, title, lede, action, band, children }: Props) {
  return (
    // The night band shows private mode's colours, by day too.
    <div className={band && styles[band]} data-mode={band === "night" ? "private" : undefined}>
      <section className={`wrap ${styles.section}`} aria-labelledby={id}>
        <div className={styles.head}>
          <div className={styles.text}>
            <p className={styles.eyebrow}>{eyebrow}</p>
            <h2 id={id}>{title}</h2>
            <p className={styles.lede}>{lede}</p>
          </div>
          {action}
        </div>
        {children}
      </section>
    </div>
  );
}
