import { Who } from "../../ui/Who/Who";
import { Either } from "./Either";
import styles from "./Landing.module.css";

// Made up: no account stands behind either.
const WALLET = "GBXQ4JZ7N2K8M5RTVW3YHCEFA6PDL9SU2QJXKMNBVCZ7YTRE4WQ7F3KD";
const FRESH = "GC7RM2VHT9PWL4XKA8QZJ5NDE3BYF6SUG2CRM7HVT4PWL9XKA8QZ4KQM";

export function ExampleBet() {
  return (
    <section className={`wrap ${styles.section} ${styles.split}`} aria-labelledby="seen">
      <div className={styles.text}>
        <h2 id="seen">The same bet, seen by everybody.</h2>
        <p>
          <Either
            day="In public, the chain shows your wallet next to every bet you place."
            night="In private, the chain shows an address nobody knows in place of your wallet."
          />
        </p>
        <p>Side, size, price and time are public either way.</p>
      </div>
      <figure className={styles.bet}>
        <figcaption>An example bet, as the chain shows it</figcaption>
        <dl>
          <div>
            <dt>Side</dt>
            <dd className={styles.yes}>Yes</dd>
          </div>
          <div>
            <dt>Size</dt>
            <dd>40 tickets</dd>
          </div>
          <div>
            <dt>Price</dt>
            <dd>62¢ each</dd>
          </div>
          <div>
            <dt>Time</dt>
            <dd>14:07</dd>
          </div>
          <div className={styles.who}>
            <dt>Who</dt>
            <dd>
              <Either
                day={<Who address={WALLET} copyable={false} />}
                night={<Who address={FRESH} copyable={false} />}
              />
              <span className={styles.note}>
                <Either day="your wallet" night="a fresh address for this one market" />
              </span>
            </dd>
          </div>
        </dl>
      </figure>
    </section>
  );
}
