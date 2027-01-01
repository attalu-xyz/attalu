import { Figure } from "../../ui/Figure/Figure";
import { dollars } from "../../ui/format";
import { NOTE } from "../../vault/vault";
import styles from "./Vault.module.css";

export function Notes({ notes }: { notes: number }) {
  return (
    <section className={styles.block}>
      <h2>Your notes</h2>
      <Figure value={notes}>
        {notes === 1 ? "note" : "notes"} left, {dollars(BigInt(notes) * NOTE)}
      </Figure>
    </section>
  );
}
