import styles from "./Landing.module.css";
import { Section } from "./Section";

// What is post-quantum here, and only that: CODING_STANDARDS.md keeps the claim off the rest of the app.
const PARTS = [
  {
    kind: "Zero-knowledge proof",
    title: "A post-quantum proof",
    words:
      "You prove that one note in the vault is yours, not which one. The proof rests on hash functions only: no elliptic curves for a quantum computer to break, and no trusted setup.",
    facts: ["About 41 KB", "Made in your browser", "Checked by the vault contract"],
  },
  {
    kind: "Signatures",
    title: "Post-quantum signatures",
    words:
      "The hidden account that holds a private bet obeys an ML-DSA-44 key, the signature standard NIST published as FIPS 204.",
    facts: ["ML-DSA-44", "FIPS 204", "2,420-byte signatures"],
  },
] as const;

export function UnderTheHood() {
  return (
    <Section
      id="hood"
      band="raised"
      eyebrow="Under the hood"
      title="A post-quantum proof and keys"
      lede="The proof that pays for a private bet, and the key of the account that places it, do not rest on the maths a quantum computer breaks."
    >
      <ul className={styles.hood}>
        {PARTS.map((part) => (
          <li key={part.title}>
            <p className={styles.eyebrow}>{part.kind}</p>
            <h3>{part.title}</h3>
            <p>{part.words}</p>
            <ul className={styles.facts}>
              {part.facts.map((fact) => (
                <li key={fact}>{fact}</li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      <p className={styles.footnote}>
        * Your wallet, the accounts that pay fees and Stellar itself still sign with Ed25519. They move to
        post-quantum keys as{" "}
        <a href="https://stellar.org/blog/foundation-news/introducing-the-quantum-preparedness-plan">
          Stellar's Quantum Preparedness Plan
        </a>{" "}
        reaches them.
      </p>
    </Section>
  );
}
