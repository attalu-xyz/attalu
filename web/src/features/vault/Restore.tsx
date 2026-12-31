import { type FormEvent, useState } from "react";
import { useAction } from "../../session/queries";
import { Button } from "../../ui/Button/Button";
import { dollars } from "../../ui/format";
import { Sheet } from "../../ui/Sheet/Sheet";
import { TextArea } from "../../ui/TextArea/TextArea";
import { toast } from "../../ui/Toaster/toast";
import { NOTE } from "../../vault/vault";
import styles from "./Vault.module.css";

interface Props {
  saved: boolean;
  notes: number;
  onRestored: () => void;
}

export function Restore({ saved, notes, onRestored }: Props) {
  const restore = useAction("restore");
  const [words, setWords] = useState("");
  const [asking, setAsking] = useState(false);

  async function replace() {
    setAsking(false);
    if (!(await restore.run(words)).ok) return;
    setWords("");
    toast("Recovery phrase restored.");
    onRestored();
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    // Without a saved phrase nothing can have been deposited, so nothing is lost.
    if (saved) setAsking(true);
    else replace();
  }

  return (
    <details className={styles.restore}>
      <summary>Use a recovery phrase you already have</summary>
      <form className={styles.block} onSubmit={submit}>
        <TextArea
          label="Recovery phrase"
          hint="All the words, in order, with spaces between."
          error={restore.error ?? undefined}
          value={words}
          onChange={(event) => setWords(event.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
        />
        <Button type="submit" variant="quiet" busy={restore.busy} disabled={!words.trim()}>
          Restore from this phrase
        </Button>
      </form>
      <Sheet open={asking} onClose={() => setAsking(false)} title="Replace your phrase?">
        <p>
          This device forgets its current phrase. Its {notes} {notes === 1 ? "note" : "notes"} (
          {dollars(BigInt(notes) * NOTE)}) and its hidden accounts, with their tickets and money, disappear
          from this app. Only the old words bring them back.
        </p>
        <Button onClick={replace}>Replace the phrase</Button>
        <Button variant="quiet" onClick={() => setAsking(false)}>
          Keep the current one
        </Button>
      </Sheet>
    </details>
  );
}
