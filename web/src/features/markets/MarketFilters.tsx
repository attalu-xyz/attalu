import { Field } from "../../ui/Field/Field";
import { Segmented } from "../../ui/Segmented/Segmented";
import styles from "./MarketFilters.module.css";
import { SHOWS, type Show } from "./markets";

const LABEL: Record<Show, string> = { open: "Open", waiting: "Waiting", resolved: "Resolved" };

interface Props {
  words: string;
  show: Show;
  /** Markets matching the search, by status; absent while loading. */
  counts?: Record<Show, number>;
  onChange: (key: "q" | "show", value: string) => void;
}

export function MarketFilters({ words, show, counts, onChange }: Props) {
  return (
    <search className={styles.filters}>
      <Field
        label="Search questions"
        type="search"
        autoComplete="off"
        value={words}
        onChange={(event) => onChange("q", event.target.value)}
      />
      <Segmented
        label="Show markets"
        value={show}
        onChange={(value) => onChange("show", value)}
        options={SHOWS.map((value) => ({
          value,
          label: counts ? `${LABEL[value]} ${counts[value]}` : LABEL[value],
        }))}
      />
    </search>
  );
}
