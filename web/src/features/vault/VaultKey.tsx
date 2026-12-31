import { useState } from "react";
import { Button } from "../../ui/Button/Button";
import { KeepKey } from "./KeepKey";
import { UseKey } from "./UseKey";
import styles from "./Vault.module.css";

/** `saved`: a copy was kept, which the first deposit asks for. */
export function VaultKey({ saved, notes }: { saved: boolean; notes: number }) {
  const [sheet, setSheet] = useState<"keep" | "use">();
  const close = () => setSheet(undefined);
  return (
    <section className={styles.block} aria-labelledby="key">
      <h2 id="key">Vault key</h2>
      <p>
        {saved
          ? "This device holds the key to your notes and private bets. A copy opens them on another device."
          : "Your first deposit makes one on this device. It opens your notes and private bets; your wallet cannot."}
      </p>
      <div className={styles.buttons}>
        {saved && (
          <Button variant="quiet" onClick={() => setSheet("keep")}>
            Copy the key
          </Button>
        )}
        <Button variant="quiet" onClick={() => setSheet("use")}>
          {saved ? "Use another key" : "I already have a key"}
        </Button>
      </div>
      <KeepKey open={sheet === "keep"} onClose={close} />
      <UseKey open={sheet === "use"} onClose={close} replaces={saved} notes={notes} />
    </section>
  );
}
