import type { RestingOrder } from "../../exchange/exchange";
import { useAction } from "../../session/queries";
import { Button } from "../../ui/Button/Button";
import { cents } from "../../ui/format";
import { Notice } from "../../ui/Notice/Notice";
import { toast } from "../../ui/Toaster/toast";
import styles from "./Portfolio.module.css";

export function OrderRow({ order, onCancelled }: { order: RestingOrder; onCancelled: () => void }) {
  const cancel = useAction("cancel");
  const what = `${order.action} order for ${order.qty} ${order.side.toUpperCase()} at ${cents(order.price)}`;
  return (
    <li className={styles.order}>
      <span>
        Waiting to {order.action}{" "}
        <strong>
          {order.qty} {order.side.toUpperCase()}
        </strong>{" "}
        at {cents(order.price)}
      </span>
      <Button
        variant="quiet"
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
      {cancel.error && (
        <div className={styles.full}>
          <Notice kind="problem">{cancel.error}</Notice>
        </div>
      )}
    </li>
  );
}
