import { useMemo, useState } from "react";
import { useAccounts, useAction, useMarkets } from "../../session/queries";
import { useSession } from "../../session/useSession";
import { Button } from "../../ui/Button/Button";
import { Figure } from "../../ui/Figure/Figure";
import { dollars } from "../../ui/format";
import { Notice } from "../../ui/Notice/Notice";
import { PageHeader } from "../../ui/PageHeader/PageHeader";
import { Skeleton } from "../../ui/Skeleton/Skeleton";
import { Ghost } from "./Ghost";
import { Holdings } from "./Holdings";
import { figures, portfolio } from "./money";
import styles from "./Portfolio.module.css";
import { Separate } from "./Separate";
import { WaitingList } from "./WaitingList";

export function PortfolioScreen() {
  const { mode, wallet } = useSession();
  const accounts = useAccounts();
  const markets = useMarkets();
  const connect = useAction("connect");
  const [connectFailed, setConnectFailed] = useState<string>();
  const data = useMemo(
    () => accounts.data && markets.data && portfolio(accounts.data, markets.data),
    [accounts.data, markets.data],
  );

  const hidden = mode === "private";
  const signedOut = !hidden && !wallet;
  const sums = data && accounts.data && figures(accounts.data, data);
  const stale = accounts.isError || markets.isError;
  const retry = () => {
    accounts.refetch();
    markets.refetch();
  };

  return (
    <>
      <PageHeader
        variant="slim"
        title="Portfolio"
        lead={hidden ? "What your hidden accounts hold." : "What you hold and what it pays."}
      >
        {!signedOut && sums && (
          <div className={styles.figures}>
            <Figure value={dollars(sums.wallet + sums.balance)}>
              <strong>Cash</strong>
              <br />
              {hidden
                ? "On your hidden accounts. Vault notes are not counted."
                : `${dollars(sums.wallet)} in your wallet, ${dollars(sums.balance)} in the market.`}
            </Figure>
            <Figure value={dollars(sums.tickets)}>
              <strong>Tickets worth now</strong>
              <br />
              At the best offer. Nothing where nobody is buying.
            </Figure>
            <Figure value={dollars(sums.claim)}>
              <strong>Waiting to claim</strong>
              <br />
              From markets that are resolved.
            </Figure>
          </div>
        )}
      </PageHeader>
      <div className={`wrap ${styles.page}`}>
        {signedOut ? (
          <Ghost>
            <h2>Connect your wallet</h2>
            <p>{connectFailed ?? "Your tickets, orders and money show up here."}</p>
            <Button
              busy={connect.busy}
              onClick={async () => {
                const done = await connect.run();
                setConnectFailed(done.ok ? undefined : done.words);
              }}
            >
              Connect wallet
            </Button>
          </Ghost>
        ) : (
          <>
            {stale && (
              <Notice
                kind="problem"
                title={data ? "Could not refresh" : "Could not load your portfolio"}
                action={
                  <Button variant="quiet" onClick={retry}>
                    Try again
                  </Button>
                }
              >
                {data ? "This is what was last read." : "Check your connection. Your money is not affected."}
              </Notice>
            )}
            {hidden && <Separate />}
            {data ? (
              <>
                <WaitingList items={data.waiting} />
                <Holdings items={data.holdings} />
              </>
            ) : (
              !stale && <Skeleton lines={6} />
            )}
          </>
        )}
      </div>
    </>
  );
}
