import { Notice } from "../../ui/Notice/Notice";

/** Below this many deposits, hiding does little. */
const SMALL_CROWD = 20;

/** What private mode hides and what it does not, beside the button. */
export function PrivacyNote({ crowd }: { crowd: number }) {
  const weak = crowd < SMALL_CROWD;
  return (
    <Notice kind={weak ? "warning" : "info"} title={weak ? "Hiding is weak right now" : "What stays visible"}>
      The size, time and price of your bet are public. Who is behind it is hidden among {crowd} deposits
      {weak ? ", which is very few to hide among" : ""}. Betting right after a deposit makes you easy to
      guess.
    </Notice>
  );
}
