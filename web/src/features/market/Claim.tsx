import type { Account, Side } from "../../exchange/exchange";
import { useAction } from "../../session/queries";
import { Button } from "../../ui/Button/Button";
import { dollars } from "../../ui/format";
import { toast } from "../../ui/Toaster/toast";
import { claimable } from "./money";
import styles from "./Screen.module.css";
import { SIDE, tickets } from "./words";

interface Props {
  account: Account;
  marketId: number;
  result: Side;
  onDone: () => void;
}

export function Claim({ account, marketId, result, onDone }: Props) {
  const claim = useAction("claim");
  const due = claimable(account, marketId, result);
  if (!due.anything) return null;
  const total = due.pays + due.returned;
  return (
    <div className={styles.claim}>
      <p>
        {due.winning
          ? `${tickets(due.winning)} of ${SIDE[result]} pay ${dollars(due.pays)}.`
          : `Your tickets are not ${SIDE[result]}, so they pay nothing.`}
        {due.returned > 0n && ` Your waiting orders give back ${dollars(due.returned)}.`}
      </p>
      <Button
        busy={claim.busy}
        onClick={() =>
          claim.run(marketId).then((r) => {
            if (!r.ok) return toast(r.words, "problem");
            toast(`Claimed ${dollars(total)}`);
            onDone();
          })
        }
      >
        {total > 0n ? `Claim ${dollars(total)}` : "Clear the losing tickets"}
      </Button>
    </div>
  );
}
