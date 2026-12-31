import type { Usd } from "../../exchange/exchange";
import { dollars } from "../../ui/format";
import { StepInput } from "../../ui/StepInput/StepInput";
import styles from "./Ticket.module.css";

interface Props {
  needed: number;
  have: number;
  count: number;
  onChange: (count: number) => void;
  balance: Usd;
  stays: Usd;
}

export function NotesToMove({ needed, have, count, onChange, balance, stays }: Props) {
  if (needed === 0) {
    return (
      <p className={styles.fine}>
        Paid from the {dollars(balance)} already in this market's hidden account. No notes to move.
      </p>
    );
  }
  return (
    <StepInput
      label="$10 notes to move"
      value={count}
      onChange={onChange}
      min={needed}
      max={have}
      hint={`You have ${have}. After this order ${dollars(stays)} stays in this market's hidden account${
        balance ? `, which already holds ${dollars(balance)}` : ""
      }.`}
    />
  );
}
