/** A market being written: what goes on chain, what is wrong with it, and keeping it across a reload. */
import type { NewMarket, Usd } from "../../exchange/exchange";
import { assetPrice } from "../../ui/format";

export interface Draft {
  /** "price" for a market the oracles settle; then only `asset`, `level` and `closes` count. */
  kind: string;
  asset: string;
  /** Dollars, as typed. */
  level: string;
  question: string;
  /** What makes YES win, in the person's words. */
  win: string;
  source: string;
  /** As a datetime-local input writes it, in local time. */
  closes: string;
}
export type Problems = Partial<Record<keyof Draft, string>>;

export const EMPTY: Draft = {
  kind: "event",
  asset: "BTC",
  level: "",
  question: "",
  win: "",
  source: "",
  closes: "",
};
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

/** The assets all three oracles know. */
export const ASSETS = ["BTC", "ETH", "XLM"] as const;

/** "100,000.50" in the token's units; null if it is no price. */
export function level(typed: string): Usd | null {
  const [, whole, part = ""] = /^(\d{1,9})(?:\.(\d{1,7}))?$/.exec(typed.replace(/[\s,$]/g, "")) ?? [];
  const units = whole === undefined ? 0n : BigInt(whole + part.padEnd(7, "0"));
  return units > 0n ? units : null;
}

const utc = (unix: number) =>
  Number.isNaN(unix)
    ? "the closing time"
    : `${new Date(unix * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC`;

function priceMarket({ asset, closes, level: typed }: Draft): NewMarket {
  const at = closesAt(closes);
  const price = level(typed);
  const shown = price ? assetPrice(price) : "…";
  return {
    question: `Will ${asset} cost ${shown} or more at ${utc(at)}?`,
    rules: rulesFor(
      `the mean price of ${asset} in US dollars given by the oracles Reflector, RedStone and Chainlink on Stellar is ${shown} or more at the closing time, ${utc(at)}.`,
    ).replace("also if the event is cancelled or late, ", ""),
    source: "Reflector, RedStone and Chainlink on Stellar",
    closesAt: at,
    target: { asset, price: price ?? 0n },
  };
}

const eventMarket = (draft: Draft): NewMarket => ({
  question: draft.question.trim(),
  rules: rulesFor(draft.win),
  source: draft.source.trim(),
  closesAt: closesAt(draft.closes),
});

export const toNewMarket = (draft: Draft) => (draft.kind === "price" ? priceMarket : eventMarket)(draft);

const TOO_SHORT = {
  question: "Ask a whole yes-or-no question.",
  win: "Say exactly what must happen: who, what, by when.",
  source: "Name the page or publication where the result can be read.",
};

/** `now` in Unix seconds. */
export function problems(draft: Draft, now: number): Problems {
  const found: Problems = {};
  if (draft.kind === "price") {
    if (!level(draft.level)) found.level = "Write a price in dollars, such as 100,000 or 0.25.";
  } else
    for (const key of ["question", "win", "source"] as const) {
      const size = bytes(key === "win" ? condition(draft.win) : draft[key]);
      if (size < LIMITS[key].min) found[key] = TOO_SHORT[key];
      else if (size > LIMITS[key].max)
        found[key] = `Too long by ${size - LIMITS[key].max} bytes. Shorten it.`;
    }
  const at = closesAt(draft.closes);
  if (Number.isNaN(at)) found.closes = "Pick the day and time when betting closes.";
  else if (at <= now) found.closes = "Pick a time in the future.";
  else if (at - now > 366 * DAY) found.closes = "Pick a time within the next 366 days.";
  return found;
}

const KEY = "open-market-draft";

/** Whatever is stored, the form gets strings. */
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
