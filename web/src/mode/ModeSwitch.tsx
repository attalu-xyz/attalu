import { useId, useRef } from "react";
import { useMode } from "./ModeProvider";
import styles from "./ModeSwitch.module.css";

/** The thumb is the sun by day, the black sun by night; the track is its opposite. */
export function ModeSwitch() {
  const { mode, flip } = useMode();
  const id = useId();
  const track = useRef<HTMLSpanElement>(null);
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
        const box = track.current?.getBoundingClientRect();
        if (!box) return;
        // The eclipse starts where the thumb comes to rest.
        flip({ x: box.right - box.height / 2, y: box.y + box.height / 2 });
      }}
    >
      <span className={styles.track} ref={track} aria-hidden="true">
        <span className={styles.sun} />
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
