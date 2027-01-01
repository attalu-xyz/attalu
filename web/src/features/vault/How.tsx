import { Link } from "react-router";
import { Picture } from "../../ui/Picture/Picture";
import styles from "./Vault.module.css";

/** The mechanism: one picture, three lines. */
export function How() {
  return (
    <section className={styles.how} aria-labelledby="hides">
      <h2 id="hides">How the vault hides you</h2>
      <Picture />
      <ol className={styles.lines}>
        <li>Put $10 notes in, among everybody's.</li>
        <li>Inside, every note looks the same.</li>
        <li>Take them out under a new name, and bet with that.</li>
      </ol>
      <Link to="/docs/private-mode">What private mode hides, and what it does not</Link>
    </section>
  );
}
