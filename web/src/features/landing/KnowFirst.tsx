import { Link } from "react-router";
import { useCrowd } from "../../session/queries";
import { Either } from "./Either";
import styles from "./Landing.module.css";
import { Section } from "./Section";

export function KnowFirst() {
  const { data, error } = useCrowd();
  return (
    <Section
      id="know"
      eyebrow="The crowd"
      title="Hiding takes a crowd"
      lede={
        <Either
          day="Private mode hides who paid, among everybody who has put money in the vault."
          night="You hide among everybody who has put money in the vault."
        />
      }
    >
      <div className={styles.stat}>
        {!error && (
          <p>
            <strong>{data?.toLocaleString("en-US") ?? "…"}</strong>
            <span>{data === 1 ? "deposit" : "deposits"} to hide among</span>
          </p>
        )}
        <p>The more deposits, the harder it is to guess who paid.</p>
        <Link to="/vault" className={styles.link}>
          Count the deposits in the vault
        </Link>
      </div>
    </Section>
  );
}
