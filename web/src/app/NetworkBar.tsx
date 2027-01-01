import { useServices } from "../session/services";
import styles from "./Shell.module.css";

const MAINNET = "Public Global Stellar Network ; September 2015";

/** Everything that is only true before mainnet is said here and nowhere else; on mainnet it is gone. */
export function NetworkBar() {
  const { demo, passphrase } = useServices();
  if (!demo && passphrase === MAINNET) return null;
  return (
    <p className={styles.network}>
      {demo
        ? "Demo: pretend money and invented markets. A reload starts over."
        : "Testnet: test money, unaudited code, and an admin sets the results."}
    </p>
  );
}
