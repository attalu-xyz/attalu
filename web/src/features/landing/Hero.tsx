import { Link } from "react-router";
import { buttonClass } from "../../ui/Button/Button";
import { Decode } from "./Decode";
import { Either } from "./Either";
import styles from "./Hero.module.css";
import { Sun } from "./Sun";

export function Hero() {
  return (
    <div className={styles.field}>
      <div className={`wrap ${styles.inner}`}>
        <div className={styles.words}>
          <h1 tabIndex={-1}>
            The market sees every future. <Either day="It sees you too." night="It doesn't see you." />
          </h1>
          <p className={styles.what}>
            <Decode
              day="Yes-or-no bets on anything people ask, on Stellar."
              night="Private bets, paid from a shared vault and unlocked by a post-quantum zero-knowledge proof made in your browser."
            />
          </p>
          <Link to="/markets" className={buttonClass()}>
            See the markets
          </Link>
        </div>
        <Sun />
      </div>
    </div>
  );
}
