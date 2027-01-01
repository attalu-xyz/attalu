import { useMode } from "../../mode/ModeProvider";
import { Who } from "../../ui/Who/Who";
import styles from "./Landing.module.css";
import { Section } from "./Section";

// Made up: no account stands behind either.
const WALLET = "GBXQ4JZ7N2K8M5RTVW3YHCEFA6PDL9SU2QJXKMNBVCZ7YTRE4WQ7F3KD";
const FRESH = "GC7RM2VHT9PWL4XKA8QZJ5NDE3BYF6SUG2CRM7HVT4PWL9XKA8QZ4KQM";

function Receipt({ mode }: { mode: "public" | "private" }) {
  const current = useMode().mode === mode;
  return (
    <figure className={styles.receipt} aria-current={current || undefined}>
      <figcaption>
        <h3>Bet in {mode}</h3>
      </figcaption>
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
        <div>
          <dt>Who</dt>
          <dd>
            {mode === "public" ? (
              <span className={styles.seen}>
                <Who address={WALLET} copyable={false} />
                <small>your wallet</small>
              </span>
            ) : (
              <>
                <del>
                  <span className="visually-hidden">Not your wallet: </span>
                  <Who address={WALLET} copyable={false} />
                </del>
                <span className={styles.fresh}>
                  <Who address={FRESH} copyable={false} />
                  <small>a fresh address for this one market</small>
                </span>
              </>
            )}
          </dd>
        </div>
      </dl>
    </figure>
  );
}

export function ExampleBet() {
  return (
    <Section
      id="seen"
      eyebrow="Public or private"
      title="The same bet, seen by everybody."
      lede="Only one line changes: who. Side, size, price and time are public either way."
    >
      <div className={styles.receipts}>
        <Receipt mode="public" />
        <Receipt mode="private" />
      </div>
    </Section>
  );
}
