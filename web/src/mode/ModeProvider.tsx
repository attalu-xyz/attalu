import { createContext, type ReactNode, useContext, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Mode } from "../session/session";
import { eclipse } from "./eclipse";

const KEY = "mode";

function saved(): Mode {
  try {
    return localStorage.getItem(KEY) === "private" ? "private" : "public";
  } catch {
    return "public"; // storage blocked
  }
}

interface ModeState {
  mode: Mode;
  /** To the other mode. `from` is where the eclipse starts, in viewport pixels. */
  flip: (from: { x: number; y: number }) => void;
}

const ModeContext = createContext<ModeState | null>(null);

export function useMode(): ModeState {
  const state = useContext(ModeContext);
  if (!state) throw new Error("useMode needs a ModeProvider");
  return state;
}

export function ModeProvider({ children }: { children: ReactNode }) {
  const [mode, setState] = useState(() => {
    const first = saved();
    document.documentElement.dataset.mode = first;
    return first;
  });
  // What was asked for last, which during a transition can be ahead of what is shown.
  const wanted = useRef(mode);
  const value = useMemo<ModeState>(
    () => ({
      mode,
      flip: (from) => {
        const next = wanted.current === "public" ? "private" : "public";
        wanted.current = next;
        try {
          localStorage.setItem(KEY, next);
        } catch {
          // storage blocked: the choice lasts until reload
        }
        eclipse(next, from, () => {
          document.documentElement.dataset.mode = wanted.current;
          flushSync(() => setState(wanted.current));
        });
      },
    }),
    [mode],
  );
  return <ModeContext value={value}>{children}</ModeContext>;
}
