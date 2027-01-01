import { type ReactNode, useState } from "react";
import { FieldFrame, type FieldText } from "../Field/Field";
import { MinusIcon, PlusIcon } from "../icons";
import styles from "./StepInput.module.css";

interface Props extends FieldText {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  /** Unit around the number: "$" before, "¢" after. */
  prefix?: string;
  suffix?: string;
  /** A unit switch at the end of the box. */
  unit?: ReactNode;
}

// Not the separator and what follows it: dropping only the separator would turn 1.50 into 150.
const whole = (draft: string) => draft.split(/[.,]/)[0] as string;

/** – value +, whole numbers only. Typing is free; leaving the box clamps to the range and step. */
export function StepInput({
  value,
  onChange,
  min = 0,
  max = 1e9,
  step = 1,
  prefix,
  suffix,
  unit,
  ...text
}: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const clamp = (n: number) => {
    const stepped = min + Math.round((n - min) / step) * step;
    return Math.min(min + Math.floor((max - min) / step) * step, Math.max(min, stepped));
  };
  const commit = () => {
    if (draft === null) return;
    if (whole(draft) !== "") onChange(clamp(Number(whole(draft))));
    setDraft(null);
  };
  const move = (by: number) => {
    setDraft(null);
    onChange(clamp(value + by));
  };
  return (
    <FieldFrame {...text} error={draft && /[.,]/.test(draft) ? "Whole numbers only." : text.error}>
      {(control) => (
        <div className={styles.box}>
          <button
            type="button"
            className={styles.step}
            aria-label={`Less ${text.label.toLowerCase()}`}
            disabled={value <= min}
            onClick={() => move(-step)}
          >
            <MinusIcon />
          </button>
          <span className={styles.value}>
            {prefix && <span aria-hidden="true">{prefix}</span>}
            <input
              {...control}
              className={styles.input}
              inputMode="numeric"
              autoComplete="off"
              style={{ width: `${Math.max(2, (draft ?? String(value)).length)}ch` }}
              value={draft ?? value}
              onChange={(event) => {
                const next = event.target.value.replace(/[^\d.,]/g, "");
                setDraft(next);
                const typed = whole(next);
                if (typed !== "" && clamp(Number(typed)) === Number(typed)) onChange(Number(typed));
              }}
              onBlur={commit}
              onKeyDown={(event) => {
                if (event.key === "Enter") commit();
                if (event.key === "ArrowUp" || event.key === "ArrowDown") {
                  event.preventDefault();
                  move(event.key === "ArrowUp" ? step : -step);
                }
              }}
            />
            {suffix && <span aria-hidden="true">{suffix}</span>}
          </span>
          <button
            type="button"
            className={styles.step}
            aria-label={`More ${text.label.toLowerCase()}`}
            disabled={value + step > max}
            onClick={() => move(step)}
          >
            <PlusIcon />
          </button>
          {unit}
        </div>
      )}
    </FieldFrame>
  );
}
