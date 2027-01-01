import { noteSteps } from "../../session/noteSteps";
import { Button } from "../../ui/Button/Button";
import { cents } from "../../ui/format";
import { Notice } from "../../ui/Notice/Notice";
import { Steps } from "../../ui/Steps/Steps";
import styles from "./Ticket.module.css";
import type { Bet, Run } from "./useBet";
import { orderWords } from "./words";

/** What is happening with the order that was sent, or why it did not go through. */
export function BetProgress({ bet, run }: { bet: Bet; run: Run }) {
  const retry = run.unsure ? undefined : bet.retry;
  const last = `${orderWords(run.order)} at ${cents(run.order.price)}`;
  // While it is on its way a button stays where one was pressed, and waits.
  const waiting = !run.error && (
    <Button variant={run.order.side} className={styles.go} busy>
      {last}
    </Button>
  );
  if (!run.notes && !run.error) return <div role="status">{waiting}</div>;
  return (
    <div className={styles.progress}>
      {waiting}
      {run.notes > 0 || !run.error ? (
        <Steps steps={noteSteps(run, last)} onRetry={retry} />
      ) : (
        run.error && (
          <Notice
            kind={run.unsure ? "warning" : "problem"}
            title={run.unsure ? "Not confirmed yet" : "Not placed"}
            action={
              retry && (
                <Button variant="quiet" onClick={retry}>
                  Try again
                </Button>
              )
            }
          >
            {run.error}
          </Notice>
        )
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
