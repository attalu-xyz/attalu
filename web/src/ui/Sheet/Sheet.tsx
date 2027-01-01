import { type ReactNode, useEffect, useId, useRef } from "react";
import { CrossIcon } from "../icons";
import styles from "./Sheet.module.css";

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}

/** For this long after opening, a press on the backdrop is the tail of a double click, not a wish to close. */
const SETTLE_MS = 300;

/** A modal dialog; on phones it rises from the bottom. */
export function Sheet({ open, onClose, title, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const openedAt = useRef(0);
  useEffect(() => {
    if (open && !ref.current?.open) {
      ref.current?.showModal();
      openedAt.current = performance.now();
    }
    if (!open && ref.current?.open) ref.current.close();
  }, [open]);
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the click closes on the backdrop; Escape does it from the keyboard
    <dialog
      ref={ref}
      className={styles.sheet}
      aria-labelledby={id}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === ref.current && performance.now() - openedAt.current > SETTLE_MS) onClose();
      }}
    >
      {open && (
        <div className={styles.body}>
          <header className={styles.head}>
            <h2 id={id}>{title}</h2>
            <button type="button" className={styles.close} aria-label="Close" onClick={onClose}>
              <CrossIcon />
            </button>
          </header>
          {children}
        </div>
      )}
    </dialog>
  );
}
