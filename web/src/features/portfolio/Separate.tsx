import { Notice } from "../../ui/Notice/Notice";

/** Why the private portfolio is in pieces, and what it does not hide. */
export function Separate() {
  return (
    <Notice title="One hidden account for each market">
      So that nobody can tie your bets together on chain. Money in one cannot be spent in another market. The
      server this app reads from is asked about all of them together, so it could connect them.
    </Notice>
  );
}
