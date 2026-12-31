import type { ReactNode } from "react";
import type { Side } from "../../exchange/exchange";
import { Button } from "../../ui/Button/Button";
import { cents } from "../../ui/format";
import { Sheet } from "../../ui/Sheet/Sheet";
import styles from "./PhoneTicket.module.css";

interface Props {
  open: boolean;
  onOpen: (side?: Side) => void;
  onClose: () => void;
  ask: { yes: number | null; no: number | null };
  /** An order is on its way: the bar leads back to it. */
  pending: boolean;
  children: ReactNode;
}

/** On phones: a fixed bar with both prices, and the ticket in a sheet. */
export function PhoneTicket({ open, onOpen, onClose, ask, pending, children }: Props) {
  const label = (side: "Yes" | "No", price: number | null) =>
    price === null ? `Trade ${side}` : `Buy ${side} ${cents(price)}`;
  return (
    <>
      <div className={styles.bar}>
        {pending ? (
          <Button onClick={() => onOpen()}>See your order</Button>
        ) : (
          <>
            <Button variant="yes" onClick={() => onOpen("yes")}>
              {label("Yes", ask.yes)}
            </Button>
            <Button variant="no" onClick={() => onOpen("no")}>
              {label("No", ask.no)}
            </Button>
          </>
        )}
      </div>
      <Sheet open={open} onClose={onClose} title="Your order">
        {children}
      </Sheet>
    </>
  );
}
