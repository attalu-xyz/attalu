import { useState } from "react";
import type { Side } from "../../exchange/exchange";
import { useAction } from "../../session/queries";
import { Button } from "../../ui/Button/Button";
import { Field } from "../../ui/Field/Field";
import { Notice } from "../../ui/Notice/Notice";
import { Segmented } from "../../ui/Segmented/Segmented";
import { toast } from "../../ui/Toaster/toast";
import styles from "./Screen.module.css";
import { SIDE } from "./words";

/** For the admin, after closing. Typed out, because nothing can undo it. */
export function Resolve({ marketId }: { marketId: number }) {
  const resolve = useAction("resolve");
  const [result, setResult] = useState<Side>("yes");
  const [typed, setTyped] = useState("");
  const sure = typed.trim().toUpperCase() === SIDE[result];
  return (
    <section aria-labelledby="resolve">
      <h2 id="resolve">Set the result</h2>
      <form
        className={styles.resolve}
        onSubmit={(event) => {
          event.preventDefault();
          if (!sure) return;
          resolve.run(marketId, result).then((r) => r.ok && toast(`Resolved ${SIDE[result]}`));
        }}
      >
        <p>Read the rules and the source. This is final: it decides who gets paid.</p>
        <Segmented
          label="Result"
          value={result}
          onChange={(value) => {
            setResult(value);
            setTyped("");
          }}
          options={[
            { value: "yes", label: "Yes wins" },
            { value: "no", label: "No wins" },
          ]}
        />
        <Field
          label={`Type ${SIDE[result]} to confirm`}
          value={typed}
          autoComplete="off"
          onChange={(event) => setTyped(event.target.value)}
        />
        <Button type="submit" variant={result} disabled={!sure} busy={resolve.busy}>
          Resolve as {SIDE[result]}, for good
        </Button>
        {resolve.error && <Notice kind="problem">{resolve.error}</Notice>}
      </form>
    </section>
  );
}
