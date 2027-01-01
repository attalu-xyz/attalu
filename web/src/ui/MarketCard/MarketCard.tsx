import type { ReactNode } from "react";
import { Odds } from "../Odds/Odds";
import styles from "./MarketCard.module.css";

interface Props {
  heading: "h2" | "h3";
  /** A link here makes the whole card lead there. */
  question: ReactNode;
  when: ReactNode;
  /** While bets are taken: the chance and what buys each side, null where nobody sells. */
  odds?: { chance: number | null; yes: ReactNode; no: ReactNode };
  /** Not open yet: the card's shape, with nothing to press. */
  placeholder?: boolean;
  children?: ReactNode;
}

/** One market: in the list, and as the preview of a new one. */
export function MarketCard({ heading: Heading, question, when, odds, placeholder, children }: Props) {
  const unsold = <p className={styles.unsold}>No sellers yet</p>;
  return (
    <article className={styles.card}>
      <div className={styles.about}>
        <Heading className={styles.question}>{question}</Heading>
        <p className={styles.when}>{when}</p>
      </div>
      {odds && (
        <>
          <Odds chance={odds.chance} sold={{ yes: odds.yes !== null, no: odds.no !== null }} />
          <div className={styles.prices}>
            {odds.yes ?? unsold}
            {odds.no ?? unsold}
          </div>
        </>
      )}
      {placeholder && (
        <>
          <Odds chance={50} sold={{ yes: false, no: false }} />
          <div className={styles.prices} aria-hidden="true">
            <span className={styles.blank}>Buy yes</span>
            <span className={styles.blank}>Buy no</span>
          </div>
        </>
      )}
      {children}
    </article>
  );
}
