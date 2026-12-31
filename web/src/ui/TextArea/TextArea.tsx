import type { TextareaHTMLAttributes } from "react";
import { FieldFrame, type FieldText } from "../Field/Field";
import field from "../Field/Field.module.css";
import styles from "./TextArea.module.css";

export function TextArea({
  label,
  hint,
  error,
  ...area
}: FieldText & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <FieldFrame label={label} hint={hint} error={error}>
      {(control) => (
        <textarea rows={4} className={`${field.control} ${styles.area}`} {...area} {...control} />
      )}
    </FieldFrame>
  );
}
