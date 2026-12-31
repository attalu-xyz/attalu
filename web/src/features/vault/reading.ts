/** The vault's judgements in words and numbers, kept out of the markup. */

import type { Usd } from "../../exchange/exchange";
import { MOST_NOTES, NOTE } from "../../vault/vault";

export const WEAK_BELOW = 20;

export function crowdReading(deposits: number): { weak: boolean; title: string; words: string } {
  if (deposits < WEAK_BELOW) {
    return {
      weak: true,
      title: "Hiding is weak right now",
      words: `With fewer than ${WEAK_BELOW} deposits, guessing which one paid is easy.`,
    };
  }
  return {
    weak: false,
    title: "Only as good as the crowd",
    words: `At best a note could come from any of ${deposits.toLocaleString("en-US")} deposits. Spent ones and recent ones narrow that down.`,
  };
}

/** The most one deposit takes: whole $10 notes the wallet can pay for, in dollars. */
export const mostDollars = (wallet: Usd) => Math.min(MOST_NOTES, Number(wallet / NOTE)) * 10;

export interface Question {
  /** Counted from 1. */
  position: number;
  answer: string;
  choices: string[];
}

/** Three words of the phrase to pick again, each among other words of it. */
export function quiz(phrase: string, random: () => number = Math.random): Question[] {
  const words = phrase.split(" ");
  const pick = <T>(from: T[]) => from.splice(Math.floor(random() * from.length), 1)[0] as T;
  const positions = words.map((_, i) => i);
  return [pick(positions), pick(positions), pick(positions)]
    .sort((a, b) => a - b)
    .map((at) => {
      const answer = words[at] as string;
      const others = [...new Set(words)].filter((w) => w !== answer);
      const choices = [answer, ...[1, 2, 3].flatMap(() => (others.length ? [pick(others)] : []))].sort();
      return { position: at + 1, answer, choices };
    });
}
