import { useState } from "react";
import { useAction } from "../../session/queries";
import { Button } from "../../ui/Button/Button";
import { Notice } from "../../ui/Notice/Notice";
import { Sheet } from "../../ui/Sheet/Sheet";
import { download, keyFile } from "./key-file";
import styles from "./Vault.module.css";

interface Props {
  open: boolean;
  onClose: () => void;
  /** What happens once a copy is kept, for the buttons: "deposit $30". */
  then?: string;
  onKept?: () => void;
}

/** Hands out a copy of the vault key, as a file or as words. The words live only while they are shown. */
export function KeepKey({ open, onClose, then, onKept }: Props) {
  const reveal = useAction("revealPhrase");
  const confirm = useAction("confirmSaved");
  const [words, setWords] = useState<string[]>();
  const and = then ? ` and ${then}` : "";
  const error = reveal.error ?? confirm.error;

  function close() {
    setWords(undefined);
    onClose();
  }
  async function kept() {
    if (!(await confirm.run()).ok) return;
    close();
    onKept?.();
  }
  async function save() {
    const key = await reveal.run();
    if (!key.ok) return;
    download("vault-key.txt", keyFile(key.value, location.host));
    await kept();
  }
  async function show() {
    const key = await reveal.run();
    if (key.ok) setWords(key.value.split(" "));
  }

  return (
    <Sheet open={open} onClose={close} title="Keep a copy of your vault key">
      <p>
        The vault does not record whose notes are whose. Only a key on this device opens yours. Without a
        copy, losing this device loses the money, and your wallet cannot bring it back.
      </p>
      {words ? (
        <>
          <ol className={styles.words} aria-label="Your vault key">
            {words.map((word, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the position is the word's identity
              <li key={i}>{word}</li>
            ))}
          </ol>
          <p className={styles.soft}>
            Write them down in order. Anyone who sees them can take the money. They are not your wallet's
            phrase.
          </p>
          <Button busy={confirm.busy} onClick={kept}>
            I wrote them down{then && `, ${then}`}
          </Button>
        </>
      ) : (
        <>
          <Button busy={reveal.busy || confirm.busy} onClick={save}>
            Download the key{and}
          </Button>
          <Button variant="quiet" onClick={show}>
            Write it down as words instead
          </Button>
        </>
      )}
      {error && <Notice kind="problem">{error}</Notice>}
    </Sheet>
  );
}
