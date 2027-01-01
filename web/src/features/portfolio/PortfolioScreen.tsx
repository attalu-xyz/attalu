import { useMemo, useState } from "react";
import { useAccounts, useAction, useMarkets } from "../../session/queries";
import { useSession } from "../../session/useSession";
import { Button } from "../../ui/Button/Button";
import { dollars } from "../../ui/format";
import { Notice } from "../../ui/Notice/Notice";
import { PageHeader } from "../../ui/PageHeader/PageHeader";
import { Skeleton } from "../../ui/Skeleton/Skeleton";
import { Holdings } from "./Holdings";
import { allInBalance, portfolio, waitingTotal } from "./money";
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
  const total = data && waitingTotal(data.waiting);
  const inWallet = hidden ? undefined : accounts.data?.[0]?.account.wallet;
  const stale = accounts.isError || markets.isError;
  const retry = () => {
    accounts.refetch();
    markets.refetch();
  };

  return (
    <>
      <PageHeader
        title="Portfolio"
        lead={
          signedOut
            ? "Your tickets and your money."
            : total
              ? allInBalance(data.waiting)
                ? `${dollars(total)} is in your balance, free to bet or withdraw.`
                : `${dollars(total)} is waiting for you.`
              : hidden
                ? "What your hidden accounts hold."
                : "What you hold and what it pays."
        }
      />
      <div className={`wrap ${styles.page}`}>
        {signedOut ? (
          <Notice
            title="Connect your wallet"
            action={
              <Button
                busy={connect.busy}
                onClick={async () => {
                  const done = await connect.run();
                  setConnectFailed(done.ok ? undefined : done.words);
                }}
              >
                Connect wallet
              </Button>
            }
          >
            {connectFailed ?? "Your tickets, orders and money show up here."}
          </Notice>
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
                <Holdings items={data.holdings} inWallet={inWallet} />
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
