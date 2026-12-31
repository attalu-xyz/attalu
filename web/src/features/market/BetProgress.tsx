import { noteSteps } from "../../session/noteSteps";
import { Button } from "../../ui/Button/Button";
import { cents } from "../../ui/format";
import { Notice } from "../../ui/Notice/Notice";
import { Steps } from "../../ui/Steps/Steps";
import styles from "./Ticket.module.css";
import type { Bet, Run } from "./useBet";
import { orderWords } from "./words";

/** What is happening with the order that was sent, or why it did not go through. */
export function BetProgress({ bet, run, onSmaller }: { bet: Bet; run: Run; onSmaller: () => void }) {
  return (
    <div className={styles.progress}>
      {run.notes > 0 ? (
        <Steps
          steps={noteSteps(run, `${orderWords(run.order)} at ${cents(run.order.price)}`)}
          onRetry={run.tooMany ? undefined : bet.retry}
        />
      ) : (
        run.error && (
          <Notice
            kind="problem"
            title="Not placed"
            action={
              run.tooMany ? undefined : (
                <Button variant="quiet" onClick={bet.retry}>
                  Try again
                </Button>
              )
            }
          >
            {run.error}
          </Notice>
        )
      )}
      {run.tooMany && (
        <>
          <p>One order can fill at most 10 waiting orders. A smaller one meets fewer of them.</p>
          {run.order.qty > 1 && (
            <Button onClick={onSmaller}>Try {Math.floor(run.order.qty / 2)} tickets instead</Button>
          )}
        </>
      )}
      {!bet.busy && run.error && (
        <>
          {run.notes > 0 && <p>Money already moved stays in this market's hidden account.</p>}
          <Button variant="quiet" onClick={bet.drop}>
            Change the order
          </Button>
        </>
      )}
    </div>
  );
}
