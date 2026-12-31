import { useId, useRef } from "react";
import { useMode } from "./ModeProvider";
import styles from "./ModeSwitch.module.css";

/** The moon is the thumb: it slides over the sun. */
export function ModeSwitch() {
  const { mode, flip } = useMode();
  const id = useId();
  const sun = useRef<HTMLSpanElement>(null);
  const hidden = mode === "private";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={hidden}
      aria-labelledby={`${id}-name`}
      aria-describedby={`${id}-means`}
      className={styles.switch}
      onClick={() => {
        const box = sun.current?.getBoundingClientRect();
        if (!box) return;
        flip({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
      }}
    >
      <span className={styles.track} aria-hidden="true">
        <span className={styles.sun} ref={sun} />
        <span className={styles.moon} />
      </span>
      <span className={styles.words}>
        <span className={styles.name}>
          <span id={`${id}-name`}>Private</span>
          <span aria-hidden="true">{hidden ? " is on" : " is off"}</span>
        </span>
        <span id={`${id}-means`} className={styles.means}>
          {hidden ? "Bets hide your wallet" : "Bets show your wallet"}
        </span>
      </span>
    </button>
  );
}
