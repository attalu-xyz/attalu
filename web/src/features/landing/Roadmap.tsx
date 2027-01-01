import { Link } from "react-router";
import { buttonClass } from "../../ui/Button/Button";
import styles from "./Landing.module.css";
import { Section } from "./Section";

// The short telling; docs/guide/roadmap.md has each milestone in full and why they come in this order.
const STEPS = [
  {
    name: "Testnet",
    status: "Done",
    words: "YES/NO markets, private bets, a post-quantum proof and hidden-account keys.",
  },
  {
    name: "Multi-outcome markets",
    status: "Next",
    words: "One question, several answers: bet on any of them.",
  },
  {
    name: "Results without one admin",
    status: "First version done",
    words: "Price oracles, and answers with money at stake.",
  },
  { name: "Mainnet", status: "Planned", words: "Real dollars, once an independent audit is done." },
  {
    name: "Post-quantum all the way",
    status: "With Stellar",
    words: "Wallets and fee accounts move as Stellar's plan does.",
  },
] as const;

export function Roadmap() {
  return (
    <Section
      id="roadmap"
      band="raised"
      eyebrow="Roadmap"
      title="Where Attalu goes next"
      lede="From testnet to mainnet, and on with Stellar."
      action={
        <Link to="/docs/roadmap" className={buttonClass("quiet")}>
          See the roadmap
        </Link>
      }
    >
      <ol className={styles.road}>
        {STEPS.map((step, i) => (
          <li key={step.name} data-status={step.status}>
            <span className={styles.step}>
              <span aria-hidden="true">{i + 1}</span>
              <span className={styles.status}>{step.status}</span>
            </span>
            <h3>{step.name}</h3>
            <p>{step.words}</p>
          </li>
        ))}
      </ol>
    </Section>
  );
}
