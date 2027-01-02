import { useServices } from "../session/services";
import styles from "./Shell.module.css";

const MAINNET = "Public Global Stellar Network ; September 2015";
const TESTNET = "Test SDF Network ; September 2015";

/** The bar's words, or null on mainnet. Any other network is one of your own, as from `scripts/local.sh`. */
export function barWords(demo: boolean, passphrase: string): string | null {
  if (demo) return "Demo: pretend money and invented markets. A reload starts over.";
  if (passphrase === MAINNET) return null;
  const network = passphrase === TESTNET ? "Testnet" : "Local network";
  return `${network}: test money and unaudited code.`;
}

/** Everything that is only true before mainnet is said here and nowhere else; on mainnet it is gone. */
export function NetworkBar() {
  const { demo, passphrase } = useServices();
  const words = barWords(demo, passphrase);
  return words && <p className={styles.network}>{words}</p>;
}
