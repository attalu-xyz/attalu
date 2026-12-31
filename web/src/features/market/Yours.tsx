import { useRef } from "react";
import { Link } from "react-router";
import type { Market } from "../../exchange/exchange";
import { useAccount } from "../../session/queries";
import { useSession } from "../../session/useSession";
import { dollars } from "../../ui/format";
import { Claim } from "./Claim";
import { LoadFailure } from "./LoadFailure";
import { Merge } from "./Merge";
import { holdings, payout } from "./money";
import { Orders } from "./Orders";
import styles from "./Screen.module.css";
import { tickets } from "./words";

/** Tickets, orders and money of the account that bets here in this mode. */
export function Yours({ market }: { market: Market }) {
  const { mode } = useSession();
  const { data, isError, refetch } = useAccount(market.id);
  const heading = useRef<HTMLHeadingElement>(null);
  // What was pressed leaves the list: keep the keyboard where it was.
  const keepFocus = () => heading.current?.focus();

  const mine = data && holdings(data, market.id);
  const nothing = !mine || (!mine.tickets.yes && !mine.tickets.no && !mine.orders.length);

  return (
    <section aria-labelledby="yours">
      <h2 id="yours" ref={heading} tabIndex={-1}>
        Yours
      </h2>
      {data === undefined ? (
        <LoadFailure failed={isError} onRetry={refetch} what="your tickets" />
      ) : (
        <>
          {nothing ? (
            <p>
              You have no tickets or orders here
              {mode === "private" ? " in this market's hidden account" : ""}.
            </p>
          ) : (
            <>
              <p>
                <strong>{tickets(mine.tickets.yes)}</strong> of YES,{" "}
                <strong>{tickets(mine.tickets.no)}</strong> of NO.
                {market.result === null &&
                  ` They pay ${dollars(payout(mine.tickets.yes))} if YES wins and ${dollars(payout(mine.tickets.no))} if NO wins.`}
              </p>
              <Orders marketId={market.id} orders={mine.orders} onDone={keepFocus} />
              {market.result === null && (
                <Merge
                  marketId={market.id}
                  pairs={Math.min(mine.tickets.yes, mine.tickets.no)}
                  onDone={keepFocus}
                />
              )}
            </>
          )}
          {market.result !== null && data && (
            <Claim account={data} marketId={market.id} result={market.result} onDone={keepFocus} />
          )}
          {data && data.balance > 0n && (
            <p className={styles.balance}>
              {dollars(data.balance)} of yours sits in the market{" "}
              {mode === "private" ? "in this hidden account" : "for any market"}.{" "}
              <Link to="/portfolio">Withdraw it in your portfolio</Link>
            </p>
          )}
        </>
      )}
    </section>
  );
}
