import { Button } from "../../ui/Button/Button";
import { cents } from "../../ui/format";
import { StepInput } from "../../ui/StepInput/StepInput";
import styles from "./Ticket.module.css";

interface Props {
  own: number | null;
  /** The best price there is to take now; null on an empty side. */
  best: number | null;
  onChange: (own: number | null) => void;
}

/** The best price unless one asks for one's own. */
export function PriceField({ own, best, onChange }: Props) {
  if (own === null) {
    return (
      <div className={styles.price}>
        <p>{best === null ? "Nobody is offering a price." : `Best price, ${cents(best)}`}</p>
        <Button variant="quiet" onClick={() => onChange(best ?? 50)}>
          Set my price
        </Button>
      </div>
    );
  }
  return (
    <div className={styles.price}>
      <StepInput label="My price" value={own} onChange={onChange} min={1} max={99} suffix="¢" />
      <Button variant="quiet" onClick={() => onChange(null)}>
        Use the best price
      </Button>
    </div>
  );
}
