import { relativeDate } from "../../ui/format";
import { MarketCard } from "../../ui/MarketCard/MarketCard";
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
      {/* As the list will show it: nobody has offered a price yet. */}
      <MarketCard
        heading="h3"
        question={question || "Your question"}
        when={Number.isNaN(at) ? "No closing time yet" : `Closes ${relativeDate(at)}`}
        placeholder
      />
      <h3 className={styles.part}>Rules</h3>
      <p className={styles.rules}>
        {draft.kind === "price" || draft.win.trim() ? rules : "Say above what makes YES win."}
      </p>
      <h3 className={styles.part}>Source</h3>
      <p>{source || "Not named yet"}</p>
    </section>
  );
}
