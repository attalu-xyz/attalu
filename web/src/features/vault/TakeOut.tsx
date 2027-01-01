import { type FormEvent, useState } from "react";
import { AddressField, cleanAddress, isAddress } from "../../session/AddressField";
import { noteSteps } from "../../session/noteSteps";
import { useAction } from "../../session/queries";
import { useSession } from "../../session/useSession";
import { Button } from "../../ui/Button/Button";
import { dollars } from "../../ui/format";
import { Notice } from "../../ui/Notice/Notice";
import { Sheet } from "../../ui/Sheet/Sheet";
import { StepInput } from "../../ui/StepInput/StepInput";
import { Steps } from "../../ui/Steps/Steps";
import { toast } from "../../ui/Toaster/toast";
import { EXIT, type FundStep } from "../../vault/vault";
import styles from "./Vault.module.css";

interface Run {
  notes: number;
  to: string;
  note: number;
  step: FundStep | "send";
  error: string | null;
}

/** Notes back into dollars without a bet: into the exit account first, then to an address. */
export function TakeOut({ notes }: { notes: number }) {
  const { wallet } = useSession();
  const fund = useAction("fund");
  const withdraw = useAction("withdraw");
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState(10);
  const [typed, setTyped] = useState("");
  const [malformed, setMalformed] = useState(false);
  const [run, setRun] = useState<Run | null>(null);
  const amount = Math.min(chosen, notes * 10);
  /** The notes are out, only the address did not take the money. */
  const stranded = run?.step === "send" && run.error !== null;
  const to = cleanAddress(typed);

  async function go(start: Run) {
    let at = start;
    const show = (part: Partial<Run>) => {
      at = { ...at, ...part };
      setRun(at);
    };
    show({ error: null });
    if (at.step !== "send") {
      // A run with an error is one tried again.
      const moved = await fund.run(
        EXIT,
        at.notes,
        (step, note) => show({ step, note }),
        start.error !== null,
      );
      if (!moved.ok) return show({ error: moved.words });
      show({ step: "send" });
    }
    const sent = await withdraw.run(EXIT, at.to);
    if (!sent.ok) return show({ error: sent.words });
    setRun(null);
    setTyped("");
    // Nothing left to send: the answer to an earlier try was lost, not the money.
    if (sent.value) toast(`${dollars(sent.value)} sent to ${at.to.slice(0, 4)}…${at.to.slice(-4)}.`);
    else toast("Nothing was left to send. An earlier try went through after all.", "problem");
  }

  function type(address: string) {
    setTyped(address);
    setMalformed(false);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    setMalformed(!isAddress(to));
    if (!isAddress(to)) return;
    setOpen(false);
    go(stranded ? { ...run, to } : { notes: amount / 10, to, note: 1, step: "proving", error: null });
  }

  if (!notes && !run) return null;
  const busy = run !== null && run.error === null;
  return (
    <section className={styles.block} aria-labelledby="take-out">
      <h2 id="take-out">Take money out</h2>
      <p>Turn notes back into dollars, without a bet.</p>
      {run && <Steps steps={noteSteps(run, `Send to ${run.to.slice(0, 4)}…`)} onRetry={() => go(run)} />}
      {run?.error && (
        <p>Notes already moved wait in a hidden account of yours. Portfolio shows it in private mode.</p>
      )}
      <Button variant="quiet" busy={busy} onClick={() => setOpen(true)}>
        {stranded ? "Send to another address" : "Take money out"}
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Take money out of the vault">
        <form className={styles.block} onSubmit={submit}>
          {!stranded && (
            <StepInput
              label="Amount"
              value={amount}
              onChange={setChosen}
              min={10}
              max={notes * 10}
              step={10}
              prefix="$"
            />
          )}
          <p>
            Everybody will see the address and the amount. All you take out this way passes through one hidden
            account, so it can be tied together. No bet is made from that account.
          </p>
          <AddressField value={typed} onChange={type} malformed={malformed} />
          {wallet && to !== wallet.address && (
            <Button variant="quiet" onClick={() => type(wallet.address)}>
              Use my wallet's address
            </Button>
          )}
          {to === wallet?.address && (
            <Notice title="This is your connected wallet">
              Everybody will see how much came back to you, and can guess that the rest was bet.
            </Notice>
          )}
          <Button type="submit" disabled={!to}>
            {stranded ? "Send" : `Take out $${amount}`}
          </Button>
        </form>
      </Sheet>
    </section>
  );
}
