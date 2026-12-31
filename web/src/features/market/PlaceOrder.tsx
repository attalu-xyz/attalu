import { useState } from "react";
import { Link } from "react-router";
import type { Account, Order } from "../../exchange/exchange";
import { useAction } from "../../session/queries";
import { TestDollars } from "../../session/TestDollars";
import { useSession } from "../../session/useSession";
import { Button, buttonClass } from "../../ui/Button/Button";
import { dollars } from "../../ui/format";
import { Notice } from "../../ui/Notice/Notice";
import { toast } from "../../ui/Toaster/toast";
import { BetProgress } from "./BetProgress";
import { funding, type Quote, setAside } from "./money";
import { NotesToMove } from "./NotesToMove";
import styles from "./Ticket.module.css";
import type { Bet } from "./useBet";
import { buttonWords, doneWords, moveAndWords } from "./words";

interface Props {
  /** Null while there is nothing that could be sent. */
  order: Order | null;
  quote: Quote | null;
  account: Account | null;
  vault: { notes: number; saved: boolean };
  bet: Bet;
  onSmaller: () => void;
}

/** From a quoted order to a sent one: connect, move notes, sign, and what happens after. */
export function PlaceOrder({ order, quote, account, vault, bet, onSmaller }: Props) {
  const { mode, wallet } = useSession();
  const connect = useAction("connect");
  const [chosen, setChosen] = useState<number | null>(null);

  if (bet.run) return <BetProgress bet={bet} run={bet.run} onSmaller={onSmaller} />;
  const hidden = mode === "private";
  if (!hidden && !wallet) {
    return (
      <Button
        onClick={() => connect.run().then((r) => !r.ok && toast(r.words, "problem"))}
        busy={connect.busy}
      >
        Connect your wallet to bet
      </Button>
    );
  }
  if (!order || !quote) return null;

  const balance = account?.balance ?? 0n;
  const cost = order.action === "buy" ? setAside(quote) : 0n;
  const move = hidden && cost > 0n ? funding(balance, cost) : null;
  const notes = move?.needed ? Math.min(vault.notes, Math.max(move.needed, chosen ?? 0)) : 0;
  const noNotes = !!move?.needed && (!vault.saved || vault.notes < move.needed);
  const available = balance + (account?.wallet ?? 0n);
  const poor = !hidden && cost > available;
  const words = buttonWords(order, quote);

  return (
    <>
      {noNotes && move ? (
        <Notice
          title={vault.saved ? "Not enough notes" : "Set up your vault first"}
          action={
            <Link to="/vault" className={buttonClass()}>
              Go to your vault
            </Link>
          }
        >
          This order needs {move.needed} $10 {move.needed === 1 ? "note" : "notes"} and you have {vault.notes}
          .
        </Notice>
      ) : (
        move && (
          <NotesToMove
            needed={move.needed}
            have={vault.notes}
            count={notes}
            onChange={setChosen}
            balance={balance}
            stays={move.stays(notes)}
          />
        )
      )}
      {poor && (
        <Notice kind="warning" title="Not enough money" action={<TestDollars />}>
          This order takes {dollars(cost)} and you have {dollars(available)}. Lower the amount.
        </Notice>
      )}
      <Button
        variant={order.side}
        className={styles.go}
        disabled={poor || noNotes}
        busy={bet.busy}
        onClick={() => bet.start(order, notes, doneWords(order, quote))}
      >
        {notes > 0 ? moveAndWords(notes, words) : words}
      </Button>
    </>
  );
}
