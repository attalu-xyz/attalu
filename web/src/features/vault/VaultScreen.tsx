import { useState } from "react";
import { useVault, useWalletDollars } from "../../session/queries";
import { Button } from "../../ui/Button/Button";
import { Notice } from "../../ui/Notice/Notice";
import { PageHeader } from "../../ui/PageHeader/PageHeader";
import { Skeleton } from "../../ui/Skeleton/Skeleton";
import { Crowd } from "./Crowd";
import { Deposit } from "./Deposit";
import { How } from "./How";
import { Notes } from "./Notes";
import { TakeOut } from "./TakeOut";
import styles from "./Vault.module.css";
import { VaultKey } from "./VaultKey";

export function VaultScreen() {
  const vault = useVault();
  /** Private mode: the person asked to deposit, for as long as this screen is open. */
  const [asked, setAsked] = useState(false);
  const wallet = useWalletDollars(asked);
  const data = vault.data;
  const failed = vault.isError || wallet.isError;

  return (
    <>
      <PageHeader variant="slim" title="Vault" lead="Pay for a bet without showing which depositor paid." />
      <div className={`wrap ${styles.page}`}>
        {failed && (
          <Notice
            kind="problem"
            title={data ? "Could not refresh" : "Could not load the vault"}
            action={
              <Button variant="quiet" onClick={() => Promise.all([vault.refetch(), wallet.refetch()])}>
                Try again
              </Button>
            }
          >
            {data ? "This is what was last read." : "Check your connection. Your money is not affected."}
          </Notice>
        )}
        {data ? (
          <>
            <Crowd deposits={data.crowd} />
            <div className={styles.cards}>
              {(wallet.held || wallet.data !== undefined) && (
                <Deposit
                  wallet={wallet.data}
                  saved={data.saved}
                  asking={wallet.isFetching}
                  onAsk={() => (asked ? wallet.refetch() : setAsked(true))}
                />
              )}
              <div className={styles.stack}>
                <Notes notes={data.notes} />
                {/* A run stopped with one key must not go on with another key's notes. */}
                <TakeOut key={data.exit} notes={data.notes} />
              </div>
              <VaultKey saved={data.saved} notes={data.notes} />
            </div>
          </>
        ) : (
          !failed && <Skeleton lines={6} />
        )}
        <How />
      </div>
    </>
  );
}
