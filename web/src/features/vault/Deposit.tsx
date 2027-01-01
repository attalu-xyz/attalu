import { useRef, useState } from "react";
import { DOLLAR, type Usd } from "../../exchange/exchange";
import { useAction } from "../../session/queries";
import { UNCONFIRMED } from "../../session/refusals";
import { TestDollars } from "../../session/TestDollars";
import { Button } from "../../ui/Button/Button";
import { dollars } from "../../ui/format";
import { StepInput } from "../../ui/StepInput/StepInput";
import { Steps } from "../../ui/Steps/Steps";
import { toast } from "../../ui/Toaster/toast";
import { KeepKey } from "./KeepKey";
import { mostDollars } from "./reading";
import styles from "./Vault.module.css";

interface Props {
  /** Null when no wallet is connected; undefined while its balance is not read. */
  wallet: Usd | null | undefined;
  saved: boolean;
  asking: boolean;
  onAsk: () => void;
}

export function Deposit({ wallet, saved, asking, onAsk }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const deposit = useAction("deposit");
  const connect = useAction("connect");
  const [chosen, setChosen] = useState(30);
  /** Dollars of the deposit under way or just failed. */
  const [sent, setSent] = useState(0);
  const [keeping, setKeeping] = useState(false);
  const most = wallet ? mostDollars(wallet) : 0;
  const amount = Math.max(10, Math.min(chosen, most));

  async function send(value: number) {
    setSent(value);
    const done = await deposit.run(value / 10);
    if (done.ok) toast(`Deposited $${value}. ${value / 10} more ${value === 10 ? "note" : "notes"}.`);
  }

  return (
    <section className={styles.block} aria-labelledby="deposit">
      <h2 id="deposit" ref={heading} tabIndex={-1}>
        Deposit
      </h2>
      {wallet === undefined ? (
        <>
          <p>
            To deposit, the app asks the RPC node for your wallet's balance. The node can tie that to your
            private bets.
          </p>
          <Button
            busy={asking}
            onClick={() => {
              // The form takes this button's place; focus stays in the section.
              heading.current?.focus();
              onAsk();
            }}
          >
            Check my wallet's balance
          </Button>
        </>
      ) : wallet === null ? (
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
          onRetry={deposit.error === UNCONFIRMED ? undefined : () => send(sent)}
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
