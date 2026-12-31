import { absoluteDate } from "../../ui/format";
import { closesAt, type Draft, toNewMarket } from "./draft";
import styles from "./Preview.module.css";

export function Preview({ draft }: { draft: Draft }) {
  const { question, rules, source } = toNewMarket(draft);
  const at = closesAt(draft.closes);
  return (
    <section className={styles.preview} aria-labelledby="preview">
      <h2 id="preview" className={styles.label}>
        How people will read it
      </h2>
      <p className={styles.question}>{question || "Your question"}</p>
      <p className={styles.soft}>
        {Number.isNaN(at) ? "No closing time yet" : `Betting closes ${absoluteDate(at)}`}
      </p>
      <h3 className={styles.part}>Rules</h3>
      <p className={styles.rules}>{draft.win.trim() ? rules : "Say above what makes YES win."}</p>
      <h3 className={styles.part}>Source</h3>
      <p>{source || "Not named yet"}</p>
    </section>
  );
}
