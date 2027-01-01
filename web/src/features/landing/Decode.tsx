import { useEffect, useRef, useState } from "react";
import { useMode } from "../../mode/ModeProvider";
import styles from "./Either.module.css";

const GLYPHS = "abcdefghijklmnopqrstuvwxyz0123456789";
const FRAMES = 24;
const FRAME_MS = 33;

/** Every letter not yet reached is a random one, as if the words were being decrypted from left to right. */
export function scrambled(text: string, reached: number, pick = Math.random): string {
  return [...text]
    .map((c, i) => (i < reached || c === " " ? c : (GLYPHS[Math.floor(pick() * GLYPHS.length)] as string)))
    .join("");
}

/**
 * Like Either, but a flip decrypts the new words in place. Screen readers get the words only, and
 * reduced motion swaps them at once. Both take the room of the longer one, so a flip moves nothing.
 */
export function Decode({ day, night }: { day: string; night: string }) {
  const { mode } = useMode();
  const text = mode === "private" ? night : day;
  const [shown, setShown] = useState(text);
  const first = useRef(true);

  useEffect(() => {
    if (first.current || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      first.current = false;
      setShown(text);
      return;
    }
    // While the eclipse sweeps the page the words are all code; they decrypt once it has passed.
    const root = document.documentElement;
    const started = Date.now();
    let frame = 0;
    const id = setInterval(() => {
      const sweeping = root.dataset.eclipse !== undefined && Date.now() - started < 2000;
      if (!sweeping) frame++;
      setShown(frame >= FRAMES ? text : scrambled(text, Math.floor((frame / FRAMES) * text.length)));
      if (frame >= FRAMES) clearInterval(id);
    }, FRAME_MS);
    return () => clearInterval(id);
  }, [text]);

  return (
    <span className={styles.either}>
      <span className={styles.away}>{day}</span>
      <span className={styles.away}>{night}</span>
      <span className="visually-hidden">{text}</span>
      <span aria-hidden="true">{shown}</span>
    </span>
  );
}
