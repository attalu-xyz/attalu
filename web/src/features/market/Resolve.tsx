import { useState } from "react";
import { type Market, other, type Resolution, type Side } from "../../exchange/exchange";
import { useAction, useResolution } from "../../session/queries";
import { useSession } from "../../session/useSession";
import { Button } from "../../ui/Button/Button";
import { absoluteDate, dollars, duration } from "../../ui/format";
import { Notice } from "../../ui/Notice/Notice";
import { Segmented } from "../../ui/Segmented/Segmented";
import { toast } from "../../ui/Toaster/toast";
import { Who } from "../../ui/Who/Who";
import styles from "./Screen.module.css";
import { condition, SIDE } from "./words";

const SIDES = [
  { value: "yes", label: "Yes wins" },
  { value: "no", label: "No wins" },
] as const;

/** How a closed market gets its result. `at` is when the market was last read, in unix seconds. */
export function Resolve({ market, at }: { market: Market; at: number }) {
  const { data, isError } = useResolution(market.id);
  return (
    <section aria-labelledby="resolve">
      <h2 id="resolve">The result</h2>
      {data ? (
        <Step marketId={market.id} at={at} now={data} />
      ) : (
        <p>{isError ? "Could not read how this market stands." : "Reading how this market stands."}</p>
      )}
    </section>
  );
}

function Step({ marketId, at, now }: { marketId: number; at: number; now: Resolution }) {
  const { target, answer, bond, peopleFrom, window, admins } = now;
  const { mode, wallet } = useSession();
  const answering = useAction("answer");
  const settling = useAction("settle");
  const voting = useAction("vote");
  const [side, setSide] = useState<Side>("yes");
  const error = answering.error ?? settling.error ?? voting.error;
  const busy = answering.busy || settling.busy || voting.busy;
  const problem = error && <Notice kind="problem">{error}</Notice>;
  if (mode === "private") {
    return <p>Your wallet signs an answer, for all to see. Switch to public to settle this market.</p>;
  }

  const settle = async () => {
    const done = await settling.run(marketId);
    if (done.ok) toast(`Resolved ${SIDE[done.value]}`);
  };
  const say = async (what: Side) => {
    if ((await answering.run(marketId, what)).ok) toast(`Answered ${SIDE[what]}`);
  };

  if (!bond) {
    const admin = admins.find((a) => a.address === wallet?.address);
    return (
      <div className={styles.resolve}>
        <p>Five answers, and people still disagree. Two of three admins now decide, for good.</p>
        <ul className={styles.orders}>
          {admins.map(({ address, vote }) => (
            <li key={address}>
              <Who address={address} /> <span>{vote ? `Voted ${SIDE[vote]}` : "No vote yet"}</span>
            </li>
          ))}
        </ul>
        {admin && (
          <>
            <Segmented label="Your vote" value={side} onChange={setSide} options={SIDES} />
            <Button
              variant={side}
              busy={busy}
              onClick={() => voting.run(marketId, side).then((r) => r.ok && toast(`Voted ${SIDE[side]}`))}
            >
              Vote {SIDE[side]}
            </Button>
          </>
        )}
        {problem}
      </div>
    );
  }

  if (answer) {
    const against = other(answer.side);
    const open = at < answer.deadline;
    return (
      <div className={styles.resolve}>
        <p>
          <Who address={answer.by} /> answered <strong>{SIDE[answer.side]}</strong>.{" "}
          {open
            ? `It becomes the result unless somebody disagrees by ${absoluteDate(answer.deadline)}.`
            : "Nobody disagreed in time. Anyone can now make it the result."}
        </p>
        {open ? (
          <>
            <p>
              To disagree you put down {dollars(bond)}, twice the bond before. If {SIDE[against]} is the
              result, you get it back with a share of what the other side put down. If not, you lose it.
            </p>
            <Button variant={against} busy={busy} onClick={() => say(against)}>
              Answer {SIDE[against]} for {dollars(bond)}
            </Button>
          </>
        ) : (
          <Button busy={busy} onClick={settle}>
            Resolve as {SIDE[answer.side]}
          </Button>
        )}
        {problem}
      </div>
    );
  }

  if (target && at < peopleFrom) {
    return (
      <div className={styles.resolve}>
        <p>
          YES wins if {condition(target)}. The contract reads the price at the closing time from three oracles
          and takes the mean. Anyone can ask it to, from five minutes after closing.
        </p>
        <Button busy={busy} onClick={settle}>
          Settle by the oracles
        </Button>
        {problem}
      </div>
    );
  }

  return (
    <form
      className={styles.resolve}
      onSubmit={(event) => {
        event.preventDefault();
        say(side);
      }}
    >
      {target && <p>The oracles gave no price in the day after closing, so people answer.</p>}
      <p>
        Anyone can say how it ended. Read the rules and the source first. You put down {dollars(bond)} and get
        it back if nobody disagrees for {duration(window)}. If somebody does and you turn out wrong, you lose
        it.
      </p>
      <Segmented label="Your answer" value={side} onChange={setSide} options={SIDES} />
      <Button type="submit" variant={side} busy={busy}>
        Answer {SIDE[side]} for {dollars(bond)}
      </Button>
      {problem}
    </form>
  );
}
