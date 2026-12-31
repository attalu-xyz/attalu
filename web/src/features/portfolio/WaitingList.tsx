import { useId, useRef } from "react";
import type { Waiting } from "./money";
import styles from "./Portfolio.module.css";
import { WaitingRow } from "./WaitingRow";

export function WaitingList({ items }: { items: Waiting[] }) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <section className={styles.section} aria-labelledby={id}>
      <h2 id={id} ref={heading} tabIndex={-1}>
        Waiting for you
      </h2>
      {items.length ? (
        <ul className={styles.list}>
          {items.map((item) => (
            <WaitingRow
              key={`${item.kind} ${item.marketId}`}
              item={item}
              // The row is about to go; keep the keyboard where it was. A frame later, because
              // nothing outside an open dialog can take focus.
              onDone={() => requestAnimationFrame(() => heading.current?.focus())}
            />
          ))}
        </ul>
      ) : (
        <p className={styles.soft}>Nothing to claim or withdraw.</p>
      )}
    </section>
  );
}
