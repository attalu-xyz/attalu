import { cents } from "../../ui/format";
import { Odds } from "../../ui/Odds/Odds";
import styles from "./Screen.module.css";

interface Props {
  chance: number | null;
  /** YES price of the last trade, null before the first. */
  last: number | null;
  /** What one ticket of each side costs right now, null when nobody offers it. */
  ask: { yes: number | null; no: number | null };
}

const price = (p: number | null) => (p === null ? "not offered" : cents(p));

export function Chance({ chance, last, ask }: Props) {
  return (
    <section aria-label="Chance" className={styles.chance}>
      <Odds chance={chance} size="l" />
      <p>
        To buy now: YES {price(ask.yes)}, NO {price(ask.no)}.{" "}
        {last === null ? "Nobody has traded yet." : `The last trade was YES at ${cents(last)}.`}
      </p>
    </section>
  );
}
