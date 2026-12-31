import { type FormEvent, useState } from "react";
import { useAction } from "../../session/queries";
import { useSession } from "../../session/useSession";
import { Button } from "../../ui/Button/Button";
import { Field } from "../../ui/Field/Field";
import { Notice } from "../../ui/Notice/Notice";
import { Sheet } from "../../ui/Sheet/Sheet";
import { toast } from "../../ui/Toaster/toast";
import styles from "./Portfolio.module.css";

interface Props {
  marketId: number;
  /** Already in words: "$4.20". */
  amount: string;
  onDone: () => void;
}

/** A hidden account's balance goes wherever the person says; the address is never filled in for them. */
export function SendOut({ marketId, amount, onDone }: Props) {
  const withdraw = useAction("withdraw");
  const { wallet } = useSession();
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState("");
  const [malformed, setMalformed] = useState(false);
  const to = address.trim().toUpperCase();

  async function send(event: FormEvent) {
    event.preventDefault();
    // The shape only; the network has the last word on the address.
    const shaped = /^G[A-Z0-9]{55}$/.test(to);
    setMalformed(!shaped);
    if (!shaped || !(await withdraw.run(marketId, to)).ok) return;
    setOpen(false);
    toast(`${amount} sent to ${to.slice(0, 4)}…${to.slice(-4)}.`);
    onDone();
  }

  return (
    <>
      <Button variant="quiet" onClick={() => setOpen(true)}>
        Withdraw {amount}
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Send to which address?">
        <form className={styles.send} onSubmit={send}>
          <p>
            An address nobody ties to you keeps the bet private; your known wallet shows everybody that the
            bet was yours. It must already hold these dollars, or be set up to.
          </p>
          <p>
            Do not use an exchange's deposit address that needs a memo: none is sent, so the money is lost.
          </p>
          <Field
            label="Address"
            value={address}
            onChange={(event) => {
              setAddress(event.target.value);
              setMalformed(false);
            }}
            error={malformed ? "An address is 56 letters and digits, starting with G." : undefined}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
          />
          {to === wallet?.address && (
            <Notice kind="warning" title="This is your connected wallet">
              Everybody will see that this bet was yours.
            </Notice>
          )}
          {withdraw.error && <Notice kind="problem">{withdraw.error}</Notice>}
          <Button type="submit" busy={withdraw.busy} disabled={!to}>
            Send {amount}
          </Button>
        </form>
      </Sheet>
    </>
  );
}
