import { useState } from "react";
import { useVault } from "../../session/queries";
import { Button } from "../../ui/Button/Button";
import { Notice } from "../../ui/Notice/Notice";
import { PageHeader } from "../../ui/PageHeader/PageHeader";
import { Skeleton } from "../../ui/Skeleton/Skeleton";
import { Crowd } from "./Crowd";
import { Deposit } from "./Deposit";
import { How } from "./How";
import { Notes } from "./Notes";
import { Phrase } from "./Phrase";
import { Restore } from "./Restore";
import styles from "./Vault.module.css";

export function VaultScreen() {
  const vault = useVault();
  // A restored phrase must not leave the old one on screen.
  const [restores, setRestores] = useState(0);
  const data = vault.data;

  return (
    <>
      <PageHeader title="Vault" lead="Pay for a bet without showing which depositor paid." />
      <div className={`wrap ${styles.page}`}>
        <How />
        {vault.isError && (
          <Notice
            kind="problem"
            title={data ? "Could not refresh" : "Could not load the vault"}
            action={
              <Button variant="quiet" onClick={() => vault.refetch()}>
                Try again
              </Button>
            }
          >
            {data ? "This is what was last read." : "Check your connection. Your money is not affected."}
          </Notice>
        )}
        {data ? (
          <div className={styles.columns}>
            <div className={styles.column}>
              <Notes notes={data.notes} />
              <Phrase key={restores} saved={data.saved} />
              <Deposit wallet={data.wallet} saved={data.saved} />
              <Restore saved={data.saved} notes={data.notes} onRestored={() => setRestores((n) => n + 1)} />
            </div>
            <Crowd deposits={data.crowd} />
          </div>
        ) : (
          !vault.isError && <Skeleton lines={6} />
        )}
      </div>
    </>
  );
}
