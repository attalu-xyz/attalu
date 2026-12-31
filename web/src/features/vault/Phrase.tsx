import { useRef, useState } from "react";
import { useAction } from "../../session/queries";
import { Button } from "../../ui/Button/Button";
import { toast } from "../../ui/Toaster/toast";
import { Confirm } from "./Confirm";
import styles from "./Vault.module.css";

/** The words are held only here, and only while on screen. */
export function Phrase({ saved }: { saved: boolean }) {
  const reveal = useAction("revealPhrase");
  const [phrase, setPhrase] = useState<string>();
  const [checking, setChecking] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  async function show() {
    const done = await reveal.run();
    if (!done.ok) return;
    setPhrase(done.value);
    heading.current?.focus();
  }
  function hide() {
    setPhrase(undefined);
    setChecking(false);
    heading.current?.focus();
  }

  return (
    <section className={styles.block} aria-labelledby="phrase">
      <h2 id="phrase" ref={heading} tabIndex={-1}>
        Recovery phrase
      </h2>
      <p>
        {saved
          ? "Saved. These words are the only way back to your notes and hidden accounts."
          : "These words are the only way back to your money. Lose them and it is gone. Write them down before you deposit."}
      </p>
      {phrase === undefined ? (
        <Button variant={saved ? "quiet" : "primary"} onClick={show}>
          Show recovery phrase
        </Button>
      ) : checking ? (
        <Confirm
          phrase={phrase}
          onBack={() => setChecking(false)}
          onSaved={() => {
            hide();
            toast("Recovery phrase saved.");
          }}
        />
      ) : (
        <>
          <ol className={styles.words} aria-label="Your recovery phrase">
            {phrase.split(" ").map((word, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the position is the word's identity
              <li key={i}>{word}</li>
            ))}
          </ol>
          <p className={styles.soft}>Anyone who sees these words can take the money. Keep them offline.</p>
          <div className={styles.buttons}>
            {!saved && <Button onClick={() => setChecking(true)}>I wrote it down</Button>}
            <Button variant="quiet" onClick={hide}>
              Hide the words
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
