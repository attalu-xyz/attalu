import { type FormEvent, useState } from "react";
import { useAction } from "../../session/queries";
import { Button } from "../../ui/Button/Button";
import { dollars } from "../../ui/format";
import { Notice } from "../../ui/Notice/Notice";
import { Sheet } from "../../ui/Sheet/Sheet";
import { TextArea } from "../../ui/TextArea/TextArea";
import { toast } from "../../ui/Toaster/toast";
import { NOTE } from "../../vault/vault";
import { keyInFile } from "./key-file";
import styles from "./Vault.module.css";

interface Props {
  open: boolean;
  onClose: () => void;
  /** Whether this device already has a key that something may have been deposited with. */
  replaces: boolean;
  notes: number;
}

/** Opens a vault made on another device. */
export function UseKey({ open, onClose, replaces, notes }: Props) {
  const restore = useAction("restore");
  const [words, setWords] = useState("");

  function close() {
    setWords("");
    onClose();
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!(await restore.run(words)).ok) return;
    close();
    toast("Your vault is open on this device.");
  }

  return (
    <Sheet open={open} onClose={close} title="Open a vault with its key">
      <form className={styles.block} onSubmit={submit}>
        <label className={styles.file}>
          Choose the key file
          <input
            type="file"
            accept=".txt,text/plain"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (file) setWords(keyInFile(await file.text()));
            }}
          />
        </label>
        <TextArea
          label="Or type its words"
          hint="All of them, in order, with spaces between."
          error={restore.error ?? undefined}
          value={words}
          onChange={(event) => setWords(event.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
        />
        {replaces && (
          <Notice kind="problem" title="This device forgets the key it has now">
            Its {notes} {notes === 1 ? "note" : "notes"} ({dollars(BigInt(notes) * NOTE)}) and its private
            bets disappear from this app. Only a copy of the old key brings them back.
          </Notice>
        )}
        <Button type="submit" busy={restore.busy} disabled={!words.trim()}>
          {replaces ? "Replace the key" : "Open the vault"}
        </Button>
      </form>
    </Sheet>
  );
}
