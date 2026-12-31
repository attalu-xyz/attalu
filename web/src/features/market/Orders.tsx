import { CENT, type RestingOrder } from "../../exchange/exchange";
import { useAction } from "../../session/queries";
import { Button } from "../../ui/Button/Button";
import { cents, dollars } from "../../ui/format";
import { toast } from "../../ui/Toaster/toast";
import styles from "./Screen.module.css";
import { SIDE, tickets } from "./words";

const back = (o: RestingOrder) =>
  o.action === "buy" ? `${dollars(BigInt(o.price * o.qty) * CENT)} back` : `${tickets(o.qty)} back`;

interface Props {
  marketId: number;
  orders: RestingOrder[];
  onDone: () => void;
}

export function Orders({ marketId, orders, onDone }: Props) {
  const cancel = useAction("cancel");
  if (!orders.length) return null;
  return (
    <>
      <h3>Waiting orders</h3>
      <ul className={styles.orders}>
        {orders.map((o) => (
          <li key={o.id}>
            <span>
              {o.action === "buy" ? "Buy" : "Sell"} {o.qty} {SIDE[o.side]} at {cents(o.price)}
            </span>
            <Button
              variant="quiet"
              disabled={cancel.busy}
              onClick={() =>
                cancel.run(marketId, o.id).then((r) => {
                  if (!r.ok) return toast(r.words, "problem");
                  toast("Order cancelled");
                  onDone();
                })
              }
            >
              Cancel, {back(o)}
            </Button>
          </li>
        ))}
      </ul>
    </>
  );
}
