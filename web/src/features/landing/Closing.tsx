import { Link } from "react-router";
import { buttonClass } from "../../ui/Button/Button";
import styles from "./Landing.module.css";

export function Closing() {
  return (
    <section className={styles.closing} aria-labelledby="pick">
      <div className={`wrap ${styles.section}`}>
        <h2 id="pick">Pick a market. Choose who sees you.</h2>
        <div className={styles.buttons}>
          <Link to="/markets" className={buttonClass()}>
            Browse the markets
          </Link>
          <Link to="/docs/private-mode" className={buttonClass("quiet")}>
            What private mode hides
          </Link>
        </div>
      </div>
    </section>
  );
}
