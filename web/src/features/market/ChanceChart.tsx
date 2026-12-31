import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import type { Trade } from "../../exchange/exchange";
import { absoluteDate, percent } from "../../ui/format";
import styles from "./ChanceChart.module.css";
import { HEIGHT, nearest, plot, TICKS } from "./chart";

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const describe = (t: Trade) =>
  `${percent(t.yesPrice)} chance of YES, ${absoluteDate(t.at)}, ${t.qty} tickets traded`;

/** The chance of YES over time. Drawn at its real width; pointer and arrow keys pick a trade. */
export function ChanceChart({ trades }: { trades: Trade[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => setWidth(entry?.contentRect.width ?? 0));
    if (box.current) watch.observe(box.current);
    return () => watch.disconnect();
  }, []);

  const { points, line, area, y, left, right, bottom } = plot(trades, width);
  const last = points.length - 1;
  const end = points[last];
  const at = picked === null ? null : Math.min(picked, last);
  const shown = at === null ? undefined : points[at];

  const onKeyDown = (event: KeyboardEvent) => {
    const from = at ?? last;
    const to = {
      ArrowLeft: from - 1,
      ArrowDown: from - 1,
      ArrowRight: from + 1,
      ArrowUp: from + 1,
      Home: 0,
      End: last,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    setPicked(Math.max(0, Math.min(last, to)));
  };
  const current = trades[at ?? last] as Trade;

  return (
    <div
      ref={box}
      className={styles.chart}
      style={{ height: HEIGHT }}
      role="slider"
      tabIndex={0}
      aria-label="Chance of YES over time, one step per trade"
      aria-valuemin={1}
      aria-valuemax={trades.length}
      aria-valuenow={(at ?? last) + 1}
      aria-valuetext={describe(current)}
      onKeyDown={onKeyDown}
      onFocus={() => setPicked(at ?? last)}
      onBlur={() => setPicked(null)}
      onPointerMove={(e) =>
        setPicked(nearest(points, e.clientX - e.currentTarget.getBoundingClientRect().left))
      }
      onPointerDown={(e) =>
        setPicked(nearest(points, e.clientX - e.currentTarget.getBoundingClientRect().left))
      }
      onPointerLeave={() => setPicked(null)}
    >
      {width > 0 && end && (
        <svg width={width} height={HEIGHT} aria-hidden="true">
          {TICKS.map((tick) => (
            <g key={tick}>
              <line className={styles.grid} x1={left} x2={right} y1={y(tick)} y2={y(tick)} />
              <text
                className={styles.tick}
                x={left - 8}
                y={y(tick)}
                textAnchor="end"
                dominantBaseline="middle"
              >
                {percent(tick)}
              </text>
            </g>
          ))}
          <text className={styles.tick} x={left} y={bottom + 20}>
            {day.format((points[0]?.at ?? 0) * 1000)}
          </text>
          {last > 0 && (
            <text className={styles.tick} x={right} y={bottom + 20} textAnchor="end">
              {day.format(end.at * 1000)}
            </text>
          )}
          <path className={styles.area} d={area} />
          <path className={styles.line} d={line} />
          {shown && <line className={styles.cross} x1={shown.x} x2={shown.x} y1={y(100)} y2={bottom} />}
          {shown && <circle className={styles.dot} cx={shown.x} cy={shown.y} r={5} />}
          <circle className={styles.dot} cx={end.x} cy={end.y} r={4} />
          <text className={styles.value} x={end.x + 10} y={end.y} dominantBaseline="middle">
            {percent(end.yesPrice)}
          </text>
        </svg>
      )}
      {shown && (
        <div
          className={styles.tip}
          // Beside the crosshair, on the side with room.
          style={shown.x < width / 2 ? { left: shown.x + 12 } : { right: width - shown.x + 12 }}
        >
          <strong>{percent(shown.yesPrice)} YES</strong>
          <span>{absoluteDate(shown.at)}</span>
          <span>{shown.qty} tickets</span>
        </div>
      )}
    </div>
  );
}
