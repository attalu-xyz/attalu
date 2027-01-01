import { Picture } from "../Picture/Picture";
import styles from "./PrivateRoad.module.css";

const STEPS = [
  ["Deposit", "Put $10 notes into the vault. Everybody can see that you did."],
  ["Prove", "Your browser makes a zero-knowledge proof that you own an unspent note, not which one."],
  ["Bet", "The vault pays $10 to a fresh account. Its bet is public."],
  ["Withdraw", "Send money to any address. One known as yours gives you away."],
] as const;

/** How a private bet works: the picture and its four steps, tied by number. */
export function PrivateRoad() {
  return (
    <div className={styles.road}>
      <div className={styles.stage}>
        <Picture />
      </div>
      <ol className={styles.steps}>
        {STEPS.map(([name, words], i) => (
          <li key={name}>
            <span className={styles.numeral} aria-hidden="true">
              {i + 1}
            </span>
            <h3>{name}</h3>
            <p>{words}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
