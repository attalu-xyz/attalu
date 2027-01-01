import type { ReactNode } from "react";
import { DOLLAR, type RestingOrder } from "../../exchange/exchange";
import { useAction } from "../../session/queries";
import { Button } from "../../ui/Button/Button";
import { cents, dollars } from "../../ui/format";
import { Notice } from "../../ui/Notice/Notice";
import { toast } from "../../ui/Toaster/toast";
import styles from "./Portfolio.module.css";

interface Props {
  order: RestingOrder;
  onCancelled: () => void;
  /** The market's cell, when this is its first row. */
  children?: ReactNode;
}

export function OrderRow({ order, onCancelled, children }: Props) {
  const cancel = useAction("cancel");
  const side = order.side.toUpperCase();
  const what = `${order.action} order for ${order.qty} ${side} at ${cents(order.price)}`;
  return (
    <tr>
      {children}
      <td>
        <strong className={`${styles.tickets} ${styles[order.side]}`}>
          {order.action === "buy" ? "Buy" : "Sell"} {order.qty} {side}
        </strong>
        <span className={styles.small}>Open order</span>
      </td>
      <td data-label="Now">Waiting at {cents(order.price)}</td>
      <td data-label="Pays if it wins">
        {dollars(BigInt(order.qty) * DOLLAR)}
        <span className={styles.small}>{order.action === "buy" ? "once bought" : "if not sold"}</span>
      </td>
      <td>
        <Button
          variant="quiet"
          className={styles.act}
          busy={cancel.busy}
          aria-label={`Cancel ${what}`}
          onClick={async () => {
            if (!(await cancel.run(order.marketId, order.id)).ok) return;
            toast(`Cancelled the ${what}.`);
            onCancelled();
          }}
        >
          Cancel
        </Button>
        {cancel.error && <Notice kind="problem">{cancel.error}</Notice>}
      </td>
    </tr>
  );
}
