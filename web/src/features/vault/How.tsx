import { Link } from "react-router";
import { PrivateRoad } from "../../ui/PrivateRoad/PrivateRoad";
import styles from "./Vault.module.css";

/** The mechanism, as the landing page tells it. */
export function How() {
  return (
    <section className={styles.how} aria-labelledby="hides">
      <h2 id="hides">How the vault hides you</h2>
      <PrivateRoad />
      <Link to="/docs/private-mode">What private mode hides, and what it does not</Link>
    </section>
  );
}
