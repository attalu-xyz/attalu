import { Link, useSearchParams } from "react-router";
import { useMarkets } from "../../session/queries";
import { explain } from "../../session/refusals";
import { useSession } from "../../session/useSession";
import { Button, buttonClass } from "../../ui/Button/Button";
import { Notice } from "../../ui/Notice/Notice";
import { PageHeader } from "../../ui/PageHeader/PageHeader";
import { Skeleton } from "../../ui/Skeleton/Skeleton";
import { MarketFilters } from "./MarketFilters";
import { MarketList } from "./MarketList";
import styles from "./MarketsScreen.module.css";
import { type Show, search, showOf, statusOf } from "./markets";

export function MarketsScreen() {
  const { data, error, dataUpdatedAt, refetch } = useMarkets();
  const { mode } = useSession();
  const [params, setParams] = useSearchParams();
  const words = params.get("q") ?? "";
  const show = showOf(params.get("show"));

  const change = (key: "q" | "show", value: string) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now);
        if (value && value !== "open") next.set(key, value);
        else next.delete(key);
        return next;
      },
      // flushSync keeps the caret in place while typing.
      { replace: true, preventScrollReset: true, flushSync: true },
    );

  // The time of the last fetch, so that each refetch moves closed markets along.
  const now = dataUpdatedAt / 1000;
  const found = search(data ?? [], words);
  const of = (status: Show) => found.filter((market) => statusOf(market, now) === status);
  const counts = data && {
    open: of("open").length,
    waiting: of("waiting").length,
    resolved: of("resolved").length,
  };

  return (
    <>
      <PageHeader
        title={`The market sees every future. ${mode === "private" ? "It doesn't see you." : "It sees you too."}`}
        lead={`Bet yes or no on what anyone asks. A winning ticket pays $1. ${
          mode === "private"
            ? "Your bets do not show your wallet."
            : "Switch to Private to keep your wallet out of it."
        }`}
      >
        <Link to="/new" className={buttonClass()}>
          Open a market
        </Link>
      </PageHeader>
      <div className="wrap">
        <MarketFilters words={words} show={show} counts={counts} onChange={change} />
        {error && (
          <Notice
            kind="problem"
            title="The markets could not be loaded"
            action={
              <Button variant="quiet" onClick={() => refetch()}>
                Try again
              </Button>
            }
          >
            {explain(error)}
          </Notice>
        )}
        {data ? (
          <MarketList
            markets={of(show)}
            show={show}
            searching={words.trim() !== ""}
            onClear={() => change("q", "")}
          />
        ) : (
          !error && (
            <div className={styles.loading}>
              <Skeleton />
              <Skeleton />
              <Skeleton />
            </div>
          )
        )}
      </div>
    </>
  );
}
