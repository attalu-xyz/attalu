import { useState } from "react";
import { Notice } from "../ui/Notice/Notice";
import { Sheet } from "../ui/Sheet/Sheet";
import { explain } from "./refusals";
import styles from "./WalletPicker.module.css";
import type { Wallet } from "./wallets";

interface Props {
  wallets: Wallet[];
  open: boolean;
  onClose: () => void;
  onPick: (wallet: Wallet, address: string) => void;
}

export function WalletPicker({ wallets, open, onClose, onPick }: Props) {
  const [asking, setAsking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function pick(wallet: Wallet) {
    setAsking(wallet.id);
    setError(null);
    try {
      onPick(wallet, await wallet.connect());
    } catch (cause) {
      setError(explain(cause));
    }
    setAsking(null);
  }
  function close() {
    setError(null);
    onClose();
  }

  return (
    <Sheet open={open} onClose={close} title="Connect a wallet">
      <p>It signs what you do in public. It never gives this app its keys.</p>
      <ul className={styles.list}>
        {wallets.map((wallet) => (
          <li key={wallet.id}>
            <button
              type="button"
              className={styles.wallet}
              aria-busy={asking === wallet.id || undefined}
              onClick={() => asking === null && pick(wallet)}
            >
              <strong>{wallet.name}</strong>
              <span>{asking === wallet.id ? "Waiting for your answer in the wallet." : wallet.about}</span>
            </button>
          </li>
        ))}
      </ul>
      {error && <Notice kind="problem">{error}</Notice>}
    </Sheet>
  );
}
