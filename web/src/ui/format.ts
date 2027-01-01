/** 62 -> "62¢" */
export const cents = (price: number) => `${price}¢`;
/** 62 -> "62%" */
export const percent = (value: number) => `${Math.round(value)}%`;

const UNITS_PER_CENT = 100_000n; // dollars are bigint units of 1e-7

/** Cuts below a cent, so nobody is shown money they do not have. */
export function dollars(units: bigint): string {
  const whole = units / UNITS_PER_CENT;
  const abs = whole < 0n ? -whole : whole;
  const rest = String(abs % 100n).padStart(2, "0");
  return `${whole < 0n ? "-" : ""}$${(abs / 100n).toLocaleString("en-US")}.${rest}`;
}

/** An asset's price, to all the digits it has: "$100,000", "$0.105". */
export const assetPrice = (units: bigint) =>
  `$${(Number(units) / 1e7).toLocaleString("en-US", { maximumFractionDigits: 7 })}`;

/** Seconds -> "20 seconds", "1 hour", "24 hours". */
export function duration(seconds: number): string {
  const [n, unit] =
    seconds < 60
      ? [seconds, "second"]
      : seconds < 3600
        ? [Math.round(seconds / 60), "minute"]
        : [Math.round(seconds / 3600), "hour"];
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}

const absolute = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });
const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

/** Unix seconds -> "3 Jan 2027, 14:00" in local time. */
export const absoluteDate = (unix: number) => absolute.format(unix * 1000);

/** Unix seconds -> "in 3 days", "2 hours ago". */
export function relativeDate(unix: number, now = Date.now()): string {
  const seconds = unix - now / 1000;
  const size = Math.abs(seconds);
  if (size < 60) return seconds < 0 ? "just now" : "in under a minute";
  if (size < 3600) return relative.format(Math.trunc(seconds / 60), "minute");
  if (size < 86_400) return relative.format(Math.trunc(seconds / 3600), "hour");
  return relative.format(Math.trunc(seconds / 86_400), "day");
}
