import { useId } from "react";
import styles from "./Segmented.module.css";

interface Props<T extends string> {
  label: string;
  /** `note` is a second line; `name` is what is read out when the two lines do not say it well. */
  options: readonly { value: T; label: string; note?: string; name?: string }[];
  value: T;
  onChange: (value: T) => void;
  /** "tiles": two large sides in their colours. "tabs": underlined. "unit": small, inside a field. */
  look?: "tiles" | "tabs" | "unit";
}

/** One of a few, as native radios: arrow keys come with them. */
export function Segmented<T extends string>({ label, options, value, onChange, look }: Props<T>) {
  const name = useId();
  return (
    <fieldset className={look ? `${styles.group} ${styles[look]}` : styles.group}>
      <legend className="visually-hidden">{label}</legend>
      {options.map((option) => (
        <label key={option.value} className={`${styles.option} ${styles[option.value] ?? ""}`}>
          <input
            type="radio"
            className="visually-hidden"
            name={name}
            aria-label={option.name}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
          />
          <span>{option.label}</span>
          {option.note && <span className={styles.note}>{option.note}</span>}
        </label>
      ))}
    </fieldset>
  );
}
