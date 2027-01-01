import { type FormEvent, useState } from "react";
import { AddressField, cleanAddress, isAddress } from "../../session/AddressField";
import { useAction } from "../../session/queries";
import { useSession } from "../../session/useSession";
import { Button } from "../../ui/Button/Button";
import { dollars } from "../../ui/format";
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
  const to = cleanAddress(address);

  async function send(event: FormEvent) {
    event.preventDefault();
    setMalformed(!isAddress(to));
    if (!isAddress(to)) return;
    const sent = await withdraw.run(marketId, to);
    if (!sent.ok) return;
    setOpen(false);
    // Nothing left to send: the answer to an earlier try was lost, not the money.
    if (sent.value) toast(`${dollars(sent.value)} sent to ${to.slice(0, 4)}…${to.slice(-4)}.`);
    else toast("Nothing was left to send. An earlier try went through after all.", "problem");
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
            bet was yours.
          </p>
          <AddressField
            value={address}
            onChange={(value) => {
              setAddress(value);
              setMalformed(false);
            }}
            malformed={malformed}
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
