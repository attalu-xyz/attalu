import { useState } from "react";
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
}

/** – value +, whole numbers only. Typing is free; leaving the box clamps to the range and step. */
export function StepInput({ value, onChange, min = 0, max = 1e9, step = 1, prefix, suffix, ...text }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const clamp = (n: number) => {
    const stepped = min + Math.round((n - min) / step) * step;
    return Math.min(min + Math.floor((max - min) / step) * step, Math.max(min, stepped));
  };
  const commit = () => {
    if (draft === null) return;
    if (draft !== "") onChange(clamp(Number(draft)));
    setDraft(null);
  };
  const move = (by: number) => {
    setDraft(null);
    onChange(clamp(value + by));
  };
  return (
    <FieldFrame {...text}>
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
                const next = event.target.value.replace(/\D/g, "");
                setDraft(next);
                if (next !== "" && clamp(Number(next)) === Number(next)) onChange(Number(next));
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
        </div>
      )}
    </FieldFrame>
  );
}
