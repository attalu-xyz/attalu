import { Link } from "react-router";
import { Either } from "./Either";
import styles from "./Landing.module.css";

export function KnowFirst() {
  return (
    <section className={`wrap ${styles.section} ${styles.split}`} aria-labelledby="know">
      <h2 id="know">What to know before you bet</h2>
      <div className={styles.text}>
        <ul className={styles.truths}>
          <li>The money is test money.</li>
          <li>Nobody has audited the code.</li>
          <li>For now, an admin sets every result.</li>
          <li>
            <Either
              day="Private mode hides you only among the other depositors."
              night="You hide only among the other depositors."
            />
          </li>
        </ul>
        <p>With few deposits, guessing who paid is easy.</p>
        <Link to="/vault" className={styles.link}>
          Count the deposits in the vault
        </Link>
      </div>
    </section>
  );
}
