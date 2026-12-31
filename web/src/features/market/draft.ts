import { useState } from "react";
import type { Side } from "../../exchange/exchange";
import type { Action } from "./money";

/** What the person has typed into the ticket. */
export interface Draft {
  side: Side;
  action: Action;
  unit: "dollars" | "tickets";
  dollars: number;
  tickets: number;
  /** A price of one's own in cents; null takes the best price. */
  own: number | null;
}

const START: Draft = { side: "yes", action: "buy", unit: "dollars", dollars: 10, tickets: 10, own: null };

/** Kept for the tab, so a reload in the middle of a private bet finds the same order. */
export function useDraft(marketId: number, asked: string | null) {
  const key = `ticket:${marketId}`;
  const [draft, setDraft] = useState<Draft>(() => {
    const kept = JSON.parse(sessionStorage.getItem(key) ?? "null") as Draft | null;
    const side = asked === "yes" || asked === "no" ? asked : null;
    return { ...START, ...kept, ...(side && { side }) };
  });
  const change = (part: Partial<Draft>) =>
    setDraft((old) => {
      const next = { ...old, ...part };
      // A price belongs to one side and one action.
      if (next.side !== old.side || next.action !== old.action) next.own = part.own ?? null;
      sessionStorage.setItem(key, JSON.stringify(next));
      return next;
    });
  return [draft, change] as const;
}

export type Change = ReturnType<typeof useDraft>[1];
