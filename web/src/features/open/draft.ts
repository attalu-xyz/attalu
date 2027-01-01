/** A market being written: what goes on chain, what is wrong with it, and keeping it across a reload. */
import type { NewMarket } from "../../exchange/exchange";

export interface Draft {
  question: string;
  /** What makes YES win, in the person's words. */
  win: string;
  source: string;
  /** As a datetime-local input writes it, in local time. */
  closes: string;
}
export type Problems = Partial<Record<keyof Draft, string>>;

export const EMPTY: Draft = { question: "", win: "", source: "", closes: "" };
const DAY = 86_400;

/** The example markets' rules begin "YES if", which after "YES wins only if:" would say it twice. */
const condition = (win: string) => win.trim().replace(/^yes\s+if\b\s*:?\s*/i, "");

const rulesFor = (win: string) =>
  `YES wins only if: ${condition(win)}\n\nIn every other case, also if the event is cancelled or late, NO wins.`;

/** The contract counts UTF-8 bytes, so a Vietnamese letter may count as two or three. */
export const bytes = (text: string) => new TextEncoder().encode(text.trim()).length;

/** `max` is what the contract allows; for the rules, less the sentences added around them. */
export const LIMITS = {
  question: { min: 8, max: 200 },
  win: { min: 20, max: 2000 - bytes(rulesFor("")) - 1 },
  source: { min: 4, max: 200 },
};

export const closesAt = (closes: string) => Math.floor(new Date(closes).getTime() / 1000);

export const toNewMarket = (draft: Draft): NewMarket => ({
  question: draft.question.trim(),
  rules: rulesFor(draft.win),
  source: draft.source.trim(),
  closesAt: closesAt(draft.closes),
});

const TOO_SHORT = {
  question: "Ask a whole yes-or-no question.",
  win: "Say exactly what must happen: who, what, by when.",
  source: "Name the page or publication where the result can be read.",
};

/** `now` in Unix seconds. */
export function problems(draft: Draft, now: number): Problems {
  const found: Problems = {};
  for (const key of ["question", "win", "source"] as const) {
    const size = bytes(key === "win" ? condition(draft.win) : draft[key]);
    if (size < LIMITS[key].min) found[key] = TOO_SHORT[key];
    else if (size > LIMITS[key].max) found[key] = `Too long by ${size - LIMITS[key].max} bytes. Shorten it.`;
  }
  const at = closesAt(draft.closes);
  if (Number.isNaN(at)) found.closes = "Pick the day and time when betting closes.";
  else if (at <= now) found.closes = "Pick a time in the future.";
  else if (at - now > 366 * DAY) found.closes = "Pick a time within the next 366 days.";
  return found;
}

const KEY = "open-market-draft";

/** Whatever is stored, the form gets four strings. */
export function loadDraft(): Draft {
  const draft = { ...EMPTY };
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    for (const key of Object.keys(EMPTY) as (keyof Draft)[]) {
      const value = (stored as Partial<Record<keyof Draft, unknown>> | null)?.[key];
      if (typeof value === "string") draft[key] = value;
    }
  } catch {
    // Unreadable: start over.
  }
  return draft;
}

export function saveDraft(draft: Draft) {
  try {
    localStorage.setItem(KEY, JSON.stringify(draft));
  } catch {
    // No storage: the draft lives until the reload.
  }
}
export const clearDraft = () => saveDraft(EMPTY);
