import { Button } from "../../ui/Button/Button";
import { cents } from "../../ui/format";
import { Notice } from "../../ui/Notice/Notice";
import { type Step, Steps } from "../../ui/Steps/Steps";
import styles from "./Ticket.module.css";
import type { Bet, Run } from "./useBet";
import { orderWords } from "./words";

/** One line per thing that happens: prove and send each note, then the bet. */
function steps(run: Run): Step[] {
  const reached = run.step === "bet" ? run.notes * 2 : (run.note - 1) * 2 + (run.step === "sending" ? 1 : 0);
  const labels = Array.from({ length: run.notes }, (_, i) => {
    const which = run.notes > 1 ? `note ${i + 1} of ${run.notes}` : "your note";
    return [`Prove ${which}`, `Send ${which}`];
  }).flat();
  labels.push(`${orderWords(run.order)} at ${cents(run.order.price)}`);
  return labels.map((label, i) => ({
    label,
    state: i < reached ? "done" : i > reached ? "todo" : run.error ? "failed" : "now",
    detail: i === reached ? (run.error ?? undefined) : undefined,
  }));
}

/** What is happening with the order that was sent, or why it did not go through. */
export function BetProgress({ bet, run, onSmaller }: { bet: Bet; run: Run; onSmaller: () => void }) {
  return (
    <div className={styles.progress}>
      {run.notes > 0 ? (
        <Steps steps={steps(run)} onRetry={run.tooMany ? undefined : bet.retry} />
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
