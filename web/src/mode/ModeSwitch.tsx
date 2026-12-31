import { useId, useRef } from "react";
import { useMode } from "./ModeProvider";
import styles from "./ModeSwitch.module.css";

/** The sun of the page: press it and the moon covers it. The eclipse starts from its middle. */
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
        if (box) flip({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
      }}
    >
      <span className={styles.words}>
        <span id={`${id}-name`}>Private</span>
        <span className={styles.state} aria-hidden="true">
          {hidden ? "on" : "off"}
        </span>
      </span>
      <span id={`${id}-means`} hidden>
        {hidden ? "Bets hide your wallet" : "Bets show your wallet"}
      </span>
      <span className={styles.sun} ref={sun} aria-hidden="true" />
    </button>
  );
}
