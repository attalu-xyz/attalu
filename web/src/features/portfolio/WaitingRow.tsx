import { Link } from "react-router";
import { useAction } from "../../session/queries";
import { Button } from "../../ui/Button/Button";
import { dollars } from "../../ui/format";
import { Notice } from "../../ui/Notice/Notice";
import { toast } from "../../ui/Toaster/toast";
import { EXIT } from "../../vault/vault";
import type { Waiting } from "./money";
import styles from "./Portfolio.module.css";
import { SendOut } from "./SendOut";

/** A claim or a balance: the large figure is what the button gets you. */
export function WaitingRow({ item, onDone }: { item: Waiting; onDone: () => void }) {
  const claim = useAction("claim");
  const withdraw = useAction("withdraw");
  const action = item.kind === "claim" ? claim : withdraw;
  const amount = dollars(item.amount);
  const hiddenBalance = item.kind === "withdraw" ? item.marketId : null;

  async function act() {
    const done = item.kind === "claim" ? await claim.run(item.marketId) : await withdraw.run(null);
    if (!done.ok) return;
    toast(
      item.kind === "claim"
        ? `Claimed ${amount}. It is in your balance now.`
        : `${amount} is back in your wallet.`,
    );
    onDone();
  }

  return (
    <li className={styles.waiting}>
      <strong className={styles.amount}>{amount}</strong>
      <div className={styles.what}>
        {item.marketId === null ? (
          <span>Your balance in the market, free to bet or withdraw.</span>
        ) : item.marketId === EXIT ? (
          <span>Taken out of the vault, not sent to an address yet.</span>
        ) : (
          <>
            <Link to={`/m/${item.marketId}`} className={styles.question}>
              {item.question}
            </Link>
            <span className={styles.soft}>
              {item.kind === "claim"
                ? `Resolved ${item.result.toUpperCase()} by the admin.`
                : "Balance of this market's hidden account."}
            </span>
          </>
        )}
      </div>
      {hiddenBalance !== null ? (
        <SendOut marketId={hiddenBalance} amount={amount} onDone={onDone} />
      ) : (
        <Button variant={item.kind === "claim" ? "primary" : "quiet"} busy={action.busy} onClick={act}>
          {item.kind === "claim" ? `Claim ${amount}` : `Withdraw ${amount} to your wallet`}
        </Button>
      )}
      {action.error && (
        <div className={styles.full}>
          <Notice kind="problem">{action.error}</Notice>
        </div>
      )}
    </li>
  );
}
