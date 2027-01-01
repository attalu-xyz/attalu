import { useRef, useState } from "react";
import { ExchangeError, type Order } from "../../exchange/exchange";
import { useAction } from "../../session/queries";
import { explain, UNCONFIRMED } from "../../session/refusals";
import type { Mode } from "../../session/session";
import { useSession } from "../../session/useSession";
import { toast } from "../../ui/Toaster/toast";
import type { FundStep } from "../../vault/vault";

export interface Run {
  mode: Mode;
  order: Order;
  /** Notes this run moves before betting. */
  notes: number;
  note: number;
  step: FundStep | "bet";
  error: string | null;
  /** The refusal was for meeting too many resting orders. */
  tooMany: boolean;
  /** The last step may still go through, so it must not be sent again at a click. */
  unsure: boolean;
  done: string;
}

const TOO_MANY = explain(new ExchangeError("too-many-matches"));

/**
 * Move notes, then bet. Lives in the screen, so closing the phone's sheet loses nothing; a reload
 * is covered by the account's balance, which says how much is still to move.
 */
export function useBet(marketId: number, onDone: () => void) {
  const { mode } = useSession();
  const fund = useAction("fund");
  const place = useAction("place");
  const [run, setRun] = useState<Run | null>(null);
  const now = useRef(mode);
  now.current = mode;

  async function go(start: Run) {
    let at = start;
    const show = (part: Partial<Run>) => {
      at = { ...at, ...part };
      setRun(at);
    };
    show({ error: null, tooMany: false, unsure: false });
    if (at.step !== "bet") {
      // A run with an error is one tried again; a changed order starts a new one.
      const again = start.error !== null;
      const moved = await fund.run(marketId, at.notes, (step, note) => show({ step, note }), again);
      if (!moved.ok) return show({ error: moved.words, unsure: moved.words === UNCONFIRMED });
      show({ step: "bet" });
    }
    // Writes sign for whatever mode is on when they run: a private bet must never go out in public.
    if (now.current !== at.mode) {
      return show({ error: "You switched mode, so the bet was not placed. Switch back to place it." });
    }
    const placed = await place.run(marketId, at.order);
    if (!placed.ok) {
      return show({
        error: placed.words,
        tooMany: placed.words === TOO_MANY,
        unsure: placed.words === UNCONFIRMED,
      });
    }
    setRun(null);
    toast(at.done);
    onDone();
  }

  return {
    /** The run of this mode; the other mode's stays out of sight. */
    run: run?.mode === mode ? run : null,
    busy: fund.busy || place.busy,
    start: (order: Order, notes: number, done: string) =>
      go({
        mode,
        order,
        notes,
        done,
        note: 1,
        step: notes ? "proving" : "bet",
        error: null,
        tooMany: false,
        unsure: false,
      }),
    retry: () => run && go(run),
    drop: () => setRun(null),
  };
}

export type Bet = ReturnType<typeof useBet>;
