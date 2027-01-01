import { Button } from "../Button/Button";
import { CheckIcon, CrossIcon } from "../icons";
import styles from "./Steps.module.css";

export interface Step {
  label: string;
  state: "todo" | "now" | "done" | "failed";
  /** Progress of this step, or why it failed. */
  detail?: string;
}

const SPOKEN = { todo: "Not started", now: "In progress", done: "Done", failed: "Failed" };

/** Progress of an action that takes several steps. `onRetry` shows on the failed one. */
export function Steps({ steps, onRetry }: { steps: readonly Step[]; onRetry?: () => void }) {
  // One step in progress only repeats the button that waits above it: say what to do meanwhile.
  if (steps.length === 1 && steps[0]?.state === "now") return <p role="status">{steps[0].detail}</p>;
  return (
    <ol className={styles.steps} aria-live="polite">
      {steps.map((step) => (
        <li
          key={step.label}
          className={styles[step.state]}
          aria-current={step.state === "now" ? "step" : undefined}
        >
          <span className={styles.mark} aria-hidden="true">
            {step.state === "done" && <CheckIcon />}
            {step.state === "failed" && <CrossIcon />}
          </span>
          <div className={styles.body}>
            <span className={styles.label}>{step.label}</span>
            <span className="visually-hidden">, {SPOKEN[step.state]}</span>
            {step.detail && <span className={styles.detail}>{step.detail}</span>}
            {step.state === "failed" && onRetry && (
              <Button variant="quiet" className={styles.retry} onClick={onRetry}>
                Try again
              </Button>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
