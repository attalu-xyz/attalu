import { useEffect, useRef, useState } from "react";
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
  /** The file was handed to the browser, which does not say whether it arrived. */
  const [downloaded, setDownloaded] = useState(false);
  const check = useRef<HTMLParagraphElement>(null);
  // The focused button is replaced. The question takes focus, so a second Enter confirms nothing.
  useEffect(() => {
    if (downloaded) check.current?.focus();
  }, [downloaded]);
  const error = reveal.error ?? confirm.error;

  function close() {
    setWords(undefined);
    setDownloaded(false);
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
    setDownloaded(true);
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
          {downloaded ? (
            <>
              <p ref={check} tabIndex={-1}>
                Check that <strong>vault-key.txt</strong> is in your downloads. This app cannot see whether it
                arrived.
              </p>
              <Button busy={confirm.busy} onClick={kept}>
                I have the file{then && `, ${then}`}
              </Button>
              <Button variant="quiet" busy={reveal.busy} onClick={save}>
                Download it again
              </Button>
            </>
          ) : (
            <Button busy={reveal.busy} onClick={save}>
              Download the key
            </Button>
          )}
          <Button variant="quiet" onClick={show}>
            Write it down as words instead
          </Button>
        </>
      )}
      {error && <Notice kind="problem">{error}</Notice>}
    </Sheet>
  );
}
