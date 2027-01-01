import { useMode } from "../../mode/ModeProvider";
import { Either } from "./Either";
import styles from "./Hero.module.css";

/** The mode switch of the landing page: the eclipse starts from its middle. */
export function Sun() {
  const { flip } = useMode();
  return (
    <button
      type="button"
      className={styles.sun}
      onClick={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        flip({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
      }}
    >
      <span className={styles.label}>
        <Either day="Cover the sun" night="Bring back the day" />
      </span>
      <span className={styles.means}>
        <Either day="and bet in private" night="and bet in public" />
      </span>
    </button>
  );
}
