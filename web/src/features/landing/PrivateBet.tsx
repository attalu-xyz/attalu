import { Picture } from "../../ui/Picture/Picture";
import { Either } from "./Either";
import styles from "./Landing.module.css";

const STEPS = [
  ["Deposit", "Put $10 notes into the vault from your wallet. Everybody can see that you did."],
  ["Prove", "Your browser proves that you own one unspent note, without saying which one."],
  ["Bet", "The vault pays $10 to a fresh account made for this one market. That account bets."],
  [
    "Withdraw",
    "Later, send the money to an address that can hold it. One that people know is yours gives you away.",
  ],
] as const;

export function PrivateBet() {
  return (
    <div className={styles.band}>
      <section className={`wrap ${styles.section}`} aria-labelledby="how">
        <div className={styles.text}>
          <h2 id="how">How a private bet works</h2>
          <p>
            <Either
              day="Cover the sun and your bets take this road."
              night="You are in private. Your bets take this road."
            />
          </p>
        </div>
        <div className={styles.road}>
          <Picture />
          <ol className={styles.steps}>
            {STEPS.map(([name, words]) => (
              <li key={name}>
                <h3>{name}</h3>
                <p>{words}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  );
}
