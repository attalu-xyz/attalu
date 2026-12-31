import type { Step } from "../ui/Steps/Steps";
import type { FundStep } from "../vault/vault";

interface Run {
  /** Notes this run moves first. */
  notes: number;
  note: number;
  /** Anything but a `FundStep` is what comes after the notes. */
  step: FundStep | "bet" | "send";
  error: string | null;
}

/** One line per thing that happens: prove and send each note, then `last`. */
export function noteSteps(run: Run, last: string): Step[] {
  const moving = run.step === "proving" || run.step === "sending";
  const reached = moving ? (run.note - 1) * 2 + (run.step === "sending" ? 1 : 0) : run.notes * 2;
  const labels = Array.from({ length: run.notes }, (_, i) => {
    const which = run.notes > 1 ? `note ${i + 1} of ${run.notes}` : "your note";
    return [`Prove ${which}`, `Send ${which}`];
  }).flat();
  labels.push(last);
  return labels.map((label, i) => ({
    label,
    state: i < reached ? "done" : i > reached ? "todo" : run.error ? "failed" : "now",
    detail: i === reached ? (run.error ?? undefined) : undefined,
  }));
}
