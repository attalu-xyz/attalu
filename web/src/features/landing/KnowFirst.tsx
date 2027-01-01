import { Link } from "react-router";
import { Either } from "./Either";
import styles from "./Landing.module.css";

export function KnowFirst() {
  return (
    <section className={`wrap ${styles.section} ${styles.split}`} aria-labelledby="know">
      <h2 id="know">Hiding takes a crowd</h2>
      <div className={styles.text}>
        <p>
          <Either
            day="Private mode hides you among everybody who has put money in the vault."
            night="You hide among everybody who has put money in the vault."
          />
        </p>
        <p>The more deposits, the harder it is to guess who paid.</p>
        <Link to="/vault" className={styles.link}>
          Count the deposits in the vault
        </Link>
      </div>
    </section>
  );
}
