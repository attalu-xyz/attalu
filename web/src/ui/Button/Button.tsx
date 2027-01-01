import type { ButtonHTMLAttributes } from "react";
import styles from "./Button.module.css";

export type Variant = "primary" | "quiet" | "yes" | "no" | "yes-soft" | "no-soft";

/** For links that look like buttons. */
export const buttonClass = (variant: Variant = "primary") => `${styles.button} ${styles[variant]}`;

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  /** Waiting: shows a spinner and ignores clicks, but keeps focus. */
  busy?: boolean;
}

export function Button({
  variant,
  busy,
  className = "",
  children,
  onClick,
  type = "button",
  ...rest
}: Props) {
  return (
    <button
      {...rest}
      type={type}
      className={`${buttonClass(variant)} ${className}`}
      aria-busy={busy || undefined}
      aria-disabled={busy || undefined}
      onClick={busy ? (event) => event.preventDefault() : onClick}
    >
      {busy && <span className={styles.spinner} aria-hidden="true" />}
      {children}
    </button>
  );
}
