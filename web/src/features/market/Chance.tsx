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

const price = (p: number | null) => (p === null ? "no sellers yet" : cents(p));

export function Chance({ chance, last, ask, loaded }: Props) {
  // Without `loaded` nothing is known about offers.
  const sold = loaded ? { yes: ask.yes !== null, no: ask.no !== null } : undefined;
  return (
    <section aria-label="Chance" className={styles.chance}>
      <Odds chance={chance} sold={sold} />
      <p>
        {loaded && `To buy now: YES ${price(ask.yes)}, NO ${price(ask.no)}. `}
        {last === null && "No recent trades."}
        {last && `The last trade was YES at ${cents(last)}.`}
      </p>
    </section>
  );
}
