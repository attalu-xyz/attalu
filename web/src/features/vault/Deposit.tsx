import { useState } from "react";
import { DOLLAR, type Usd } from "../../exchange/exchange";
import { useAction } from "../../session/queries";
import { TestDollars } from "../../session/TestDollars";
import { Button } from "../../ui/Button/Button";
import { dollars } from "../../ui/format";
import { StepInput } from "../../ui/StepInput/StepInput";
import { Steps } from "../../ui/Steps/Steps";
import { toast } from "../../ui/Toaster/toast";
import { KeepKey } from "./KeepKey";
import { mostDollars } from "./reading";
import styles from "./Vault.module.css";

/** `wallet` is null when none is connected. */
export function Deposit({ wallet, saved }: { wallet: Usd | null; saved: boolean }) {
  const deposit = useAction("deposit");
  const connect = useAction("connect");
  const [chosen, setChosen] = useState(30);
  /** Dollars of the deposit under way or just failed. */
  const [sent, setSent] = useState(0);
  const [keeping, setKeeping] = useState(false);
  const most = wallet === null ? 0 : mostDollars(wallet);
  const amount = Math.max(10, Math.min(chosen, most));

  async function send(value: number) {
    setSent(value);
    const done = await deposit.run(value / 10);
    if (done.ok) toast(`Deposited $${value}. ${value / 10} more ${value === 10 ? "note" : "notes"}.`);
  }

  return (
    <section className={styles.block} aria-labelledby="deposit">
      <h2 id="deposit">Deposit</h2>
      {wallet === null ? (
        <>
          <p>Your wallet pays for notes. Connect it first.</p>
          <Button busy={connect.busy} onClick={() => connect.run()}>
            Connect wallet
          </Button>
          {connect.error && <p role="alert">{connect.error}</p>}
        </>
      ) : most < 10 ? (
        <>
          <p>A note costs $10. Your wallet has {dollars(wallet)}.</p>
          <TestDollars />
        </>
      ) : (
        <>
          <StepInput
            label="Amount"
            value={amount}
            onChange={setChosen}
            min={10}
            max={most}
            step={10}
            prefix="$"
          />
          <p>
            Costs {dollars(BigInt(amount) * DOLLAR)} from your wallet, leaving{" "}
            {dollars(wallet - BigInt(amount) * DOLLAR)}. Your wallet signs it, for all to see.
          </p>
          <Button busy={deposit.busy} onClick={() => (saved ? send(amount) : setKeeping(true))}>
            Deposit ${amount}
          </Button>
          <KeepKey
            open={keeping}
            onClose={() => setKeeping(false)}
            then={`deposit $${amount}`}
            onKept={() => send(amount)}
          />
        </>
      )}
      {(deposit.busy || deposit.error) && (
        <Steps
          onRetry={() => send(sent)}
          steps={[
            {
              label: `Deposit $${sent}`,
              state: deposit.busy ? "now" : "failed",
              detail: deposit.busy ? "Waiting for the network. Keep this page open." : (deposit.error ?? ""),
            },
          ]}
        />
      )}
    </section>
  );
}
