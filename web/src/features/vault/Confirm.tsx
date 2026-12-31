import { useState } from "react";
import { useAction } from "../../session/queries";
import { Button } from "../../ui/Button/Button";
import { Notice } from "../../ui/Notice/Notice";
import { Segmented } from "../../ui/Segmented/Segmented";
import { quiz } from "./reading";
import styles from "./Vault.module.css";

interface Props {
  phrase: string;
  onBack: () => void;
  onSaved: () => void;
}

export function Confirm({ phrase, onBack, onSaved }: Props) {
  const confirm = useAction("confirmSaved");
  const [questions] = useState(() => quiz(phrase));
  const [picked, setPicked] = useState<Record<number, string>>({});
  const [wrong, setWrong] = useState<number>();

  async function check() {
    const miss = questions.find((q) => picked[q.position] !== q.answer);
    setWrong(miss?.position);
    if (!miss && (await confirm.run()).ok) onSaved();
  }

  return (
    <>
      {questions.map((q) => (
        <div key={q.position} className={styles.question}>
          <span aria-hidden="true">Word {q.position}</span>
          <Segmented
            label={`Word ${q.position}`}
            value={picked[q.position] ?? ""}
            onChange={(word) => setPicked({ ...picked, [q.position]: word })}
            options={q.choices.map((word) => ({ value: word, label: word }))}
          />
        </div>
      ))}
      {wrong !== undefined && (
        <Notice kind="problem">That is not word {wrong}. Look at your phrase again.</Notice>
      )}
      {confirm.error && <Notice kind="problem">{confirm.error}</Notice>}
      <div className={styles.buttons}>
        <Button busy={confirm.busy} onClick={check}>
          Confirm the words
        </Button>
        <Button variant="quiet" onClick={onBack}>
          Show the phrase again
        </Button>
      </div>
    </>
  );
}
