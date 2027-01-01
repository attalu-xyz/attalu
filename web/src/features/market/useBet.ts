import { useRef, useSyncExternalStore } from "react";
import type { Order, Usd } from "../../exchange/exchange";
import { useAction } from "../../session/queries";
import { UNCONFIRMED } from "../../session/refusals";
import { type Services, useServices } from "../../session/services";
import type { Mode } from "../../session/session";
import { useSession } from "../../session/useSession";
import { toast } from "../../ui/Toaster/toast";
import type { FundStep } from "../../vault/vault";
import { partWords } from "./words";

export interface Run {
  mode: Mode;
  order: Order;
  /** Notes this run moves before betting. */
  notes: number;
  note: number;
  step: FundStep | "bet";
  error: string | null;
  /** The last step may still go through, so it must not be sent again at a click. */
  unsure: boolean;
  /** The account's balance that `notes` was worked out from. */
  seen?: Usd;
  done: string;
}

/**
 * Runs by market and mode, for as long as the page is open: leaving the screen in the middle of one
 * loses neither its progress nor the guard against betting twice. Kept with the services they use.
 */
const kept = new WeakMap<Services, Map<string, Run>>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
function runsOf(services: Services) {
  const runs = kept.get(services) ?? new Map<string, Run>();
  kept.set(services, runs);
  return {
    get: (key: string) => runs.get(key) ?? null,
    set(key: string, run: Run | null) {
      if (run) runs.set(key, run);
      else runs.delete(key);
      for (const listener of listeners) listener();
    },
  };
}

/** Move notes, then bet. A reload is covered by the account's balance, which says how much is still to move. */
export function useBet(marketId: number, onDone: () => void) {
  const { mode } = useSession();
  const fund = useAction("fund");
  const place = useAction("place");
  const runs = runsOf(useServices());
  const keyOf = (m: Mode) => `${marketId}/${m}`;
  /** The run of this mode; the other mode's stays out of sight. */
  const run = useSyncExternalStore(subscribe, () => runs.get(keyOf(mode)));
  const now = useRef(mode);
  now.current = mode;

  async function go(start: Run) {
    const key = keyOf(start.mode);
    // A double click, or a Buy pressed again after coming back.
    if (runs.get(key)?.error === null) return;
    let at = start;
    const show = (part: Partial<Run>) => {
      at = { ...at, ...part };
      runs.set(key, at);
    };
    show({ error: null, unsure: false });
    if (at.step !== "bet") {
      // A run with an error is one tried again; a changed order starts a new one.
      const again = start.error !== null;
      const moved = await fund.run(marketId, at.notes, (step, note) => show({ step, note }), again, at.seen);
      if (!moved.ok) return show({ error: moved.words, unsure: moved.words === UNCONFIRMED });
      show({ step: "bet" });
    }
    // Writes sign for whatever mode is on when they run: a private bet must never go out in public.
    if (now.current !== at.mode) {
      return show({ error: "You switched mode, so the bet was not placed. Switch back to place it." });
    }
    const placed = await place.run(marketId, at.order);
    if (!placed.ok) return show({ error: placed.words, unsure: placed.words === UNCONFIRMED });
    runs.set(key, null);
    const { unfilled } = placed.value;
    // Stays until dismissed: the person may not have noticed that less was bought.
    if (unfilled) toast(partWords(at.order, unfilled), "problem");
    else toast(at.done);
    onDone();
  }

  return {
    run,
    busy: run !== null && run.error === null,
    start: (order: Order, notes: number, done: string, seen?: Usd) =>
      go({
        mode,
        order,
        notes,
        seen,
        done,
        note: 1,
        step: notes ? "proving" : "bet",
        error: null,
        unsure: false,
      }),
    retry: () => run && go(run),
    drop: () => runs.set(keyOf(mode), null),
  };
}

export type Bet = ReturnType<typeof useBet>;
