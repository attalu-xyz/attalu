import { useState } from "react";
import { useAction } from "../../session/queries";
import { Button } from "../../ui/Button/Button";
import { dollars } from "../../ui/format";
import { StepInput } from "../../ui/StepInput/StepInput";
import { toast } from "../../ui/Toaster/toast";
import { payout } from "./money";
import styles from "./Screen.module.css";

/** A YES and a NO together are always worth $1. */
export function Merge({ marketId, pairs, onDone }: { marketId: number; pairs: number; onDone: () => void }) {
  const merge = useAction("merge");
  const [chosen, setChosen] = useState<number | null>(null);
  if (pairs < 1) return null;
  const count = Math.min(chosen ?? pairs, pairs);
  return (
    <div className={styles.merge}>
      <h3>Merge pairs</h3>
      <StepInput
        label="Pairs"
        value={count}
        onChange={setChosen}
        min={1}
        max={pairs}
        hint="One YES and one NO ticket together turn back into $1."
      />
      <Button
        busy={merge.busy}
        onClick={() =>
          merge.run(marketId, count).then((r) => {
            if (!r.ok) return toast(r.words, "problem");
            toast(`Merged into ${dollars(payout(count))}`);
            onDone();
          })
        }
      >
        Merge {count} {count === 1 ? "pair" : "pairs"} for {dollars(payout(count))}
      </Button>
    </div>
  );
}
