import { CopyIcon } from "../icons";
import { toast } from "../Toaster/toast";
import styles from "./Who.module.css";

/** An account: its short address with a copy button, or "Hidden" when there is none to show. */
export function Who({ address, copyable = true }: { address: string | null; copyable?: boolean }) {
  if (address === null)
    return (
      <span className={styles.who}>
        <span className={styles.bar} aria-hidden="true" />
        Hidden
      </span>
    );
  const copy = () =>
    navigator.clipboard.writeText(address).then(
      () => toast("Address copied"),
      () => toast("Could not copy the address", "problem"),
    );
  return (
    <span className={styles.who}>
      <span className={styles.address} title={address}>
        {address.slice(0, 4)}…{address.slice(-4)}
      </span>
      {copyable && (
        <button type="button" className={styles.copy} aria-label={`Copy address ${address}`} onClick={copy}>
          <CopyIcon />
        </button>
      )}
    </span>
  );
}
