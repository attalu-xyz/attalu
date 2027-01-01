import type { Mode } from "../session/session";
import "./eclipse.css";

/** The corona element is this big; its bright ring sits at RIM of the way out (see eclipse.css). */
const SIZE = 480;
const RIM = 0.9;
let latest = 0;

const duration = (token: string) => {
  const value = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  // Builds rewrite 1100ms as 1.1s.
  return Number.parseFloat(value) * (value.endsWith("ms") ? 1 : 1000);
};

/**
 * Plays the change to `to` over the whole page. `apply` must update the DOM synchronously and be safe to
 * run again: a later flip skips the running transition, whose `apply` still runs.
 */
export function eclipse(to: Mode, from: { x: number; y: number }, apply: () => void) {
  const run = ++latest;
  const root = document.documentElement;
  delete root.dataset.eclipse;

  if (!document.startViewTransition) return dip(apply);

  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let corona: HTMLElement | undefined;
  let effects: Animation[] = [];
  const transition = document.startViewTransition(() => {
    apply();
    // Two elements with one view-transition-name would cancel the transition.
    for (const old of document.querySelectorAll(".corona")) old.remove();
    if (still || run !== latest) return; // reduced motion keeps the browser's own short cross-fade
    root.dataset.eclipse = to;
    corona = document.createElement("div");
    corona.className = "corona";
    corona.style.left = `${from.x}px`;
    corona.style.top = `${from.y}px`;
    document.body.append(corona);
  });

  transition.ready.then(
    () => {
      if (!corona) return;
      // Far enough to cover the corner of the screen furthest from the switch.
      const radius = Math.hypot(
        Math.max(from.x, innerWidth - from.x),
        Math.max(from.y, innerHeight - from.y),
      );
      const timing: KeyframeAnimationOptions = {
        duration: duration("--eclipse"),
        easing: getComputedStyle(root).getPropertyValue("--ease-sweep"),
        fill: "both",
      };
      const circle = (r: number) => `circle(${r}px at ${from.x}px ${from.y}px)`;
      const ring = (r: number) => `scale(${r / ((SIZE / 2) * RIM)})`;
      // Night: the shadow grows out of the switch. Day: the same shadow draws back into it.
      const night = to === "private";
      const [start, end] = night ? [0, radius] : [radius, 0];
      effects = [
        root.animate(
          { clipPath: [circle(start), circle(end)] },
          { ...timing, pseudoElement: `::view-transition-${night ? "new" : "old"}(root)` },
        ),
        // The day page loses its colour before the shadow has crossed it, and gets it back last.
        root.animate(
          {
            filter: ["none", "grayscale(1) contrast(1.15)", "grayscale(1) contrast(1.15)"],
            offset: [0, 0.45, 1],
          },
          {
            duration: timing.duration,
            fill: "both",
            direction: night ? "normal" : "reverse",
            pseudoElement: `::view-transition-${night ? "old" : "new"}(root)`,
          },
        ),
        root.animate(
          { transform: [ring(start), ring(end)] },
          { ...timing, pseudoElement: "::view-transition-new(corona)" },
        ),
      ];
    },
    () => {}, // skipped by a later flip
  );

  transition.finished.finally(() => {
    // They are filled, so they would hold on the next flip too and hide its old page from the start.
    for (const effect of effects) effect.cancel();
    corona?.remove();
    if (run === latest) delete root.dataset.eclipse;
  });
}

/** No View Transitions: the old ground colour fades off the new page. */
function dip(apply: () => void) {
  const veil = document.createElement("div");
  veil.className = "veil";
  veil.style.background = getComputedStyle(document.body).backgroundColor;
  apply();
  document.body.append(veil);
  const fade = veil.animate?.({ opacity: [1, 0] }, { duration: duration("--slow"), fill: "forwards" });
  if (fade) fade.finished.finally(() => veil.remove());
  else veil.remove();
}
