import { cents } from "../../ui/format";
import { Odds } from "../../ui/Odds/Odds";
import styles from "./Screen.module.css";

interface Props {
  chance: number | null;
  /** YES price of the last trade, null without a recent one: nodes forget after a week or so. */
  last: number | null | undefined;
  /** What one ticket of each side costs right now, null when nobody offers it. */
  ask: { yes: number | null; no: number | null };
  /** False until both books have been read: until then nothing is known about offers. */
  loaded: boolean;
}

const price = (p: number | null) => (p === null ? "not offered" : cents(p));

export function Chance({ chance, last, ask, loaded }: Props) {
  return (
    <section aria-label="Chance" className={styles.chance}>
      <Odds chance={chance} size="l" />
      <p>
        {loaded && `To buy now: YES ${price(ask.yes)}, NO ${price(ask.no)}. `}
        {last === null && "No recent trades."}
        {last && `The last trade was YES at ${cents(last)}.`}
      </p>
    </section>
  );
}
