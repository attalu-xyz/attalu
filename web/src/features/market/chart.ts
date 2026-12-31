/** Where the trades fall on the chart. Only trades are points; nothing is made up between them. */
import type { Trade } from "../../exchange/exchange";

export const TICKS = [0, 25, 50, 75, 100];
export const HEIGHT = 240;
/** Room for the tick labels on the left, the end value on the right, the dates below. */
const PAD = { left: 44, right: 52, top: 12, bottom: 28 };

export interface Point extends Trade {
  x: number;
  y: number;
}

export function plot(trades: Trade[], width: number) {
  const inner = Math.max(0, width - PAD.left - PAD.right);
  const bottom = HEIGHT - PAD.bottom;
  const first = trades[0]?.at ?? 0;
  const span = (trades.at(-1)?.at ?? 0) - first;
  const y = (chance: number) => bottom - (chance / 100) * (bottom - PAD.top);
  const points: Point[] = trades.map((trade) => ({
    ...trade,
    // All at one moment: in the middle.
    x: PAD.left + (span ? ((trade.at - first) / span) * inner : inner / 2),
    y: y(trade.yesPrice),
  }));
  // A price holds until the next trade: across, then up or down.
  const line = points.map((p, i) => (i ? `H${p.x}V${p.y}` : `M${p.x},${p.y}`)).join("");
  const end = points.at(-1);
  const area = end && points[0] ? `${line}V${bottom}H${points[0].x}Z` : "";
  return { points, line, area, y, left: PAD.left, right: PAD.left + inner, bottom };
}

/** The trade closest in time to `x`; among equals the latest, which is the price that held. */
export function nearest(points: Point[], x: number): number {
  let found = 0;
  for (const [i, p] of points.entries()) {
    if (Math.abs(p.x - x) <= Math.abs((points[found] as Point).x - x)) found = i;
  }
  return found;
}
