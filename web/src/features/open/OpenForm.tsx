import { type FormEvent, useState } from "react";
import { Button } from "../../ui/Button/Button";
import { Field } from "../../ui/Field/Field";
import { absoluteDate } from "../../ui/format";
import { Notice } from "../../ui/Notice/Notice";
import { Segmented } from "../../ui/Segmented/Segmented";
import { TextArea } from "../../ui/TextArea/TextArea";
import { ASSETS, bytes, closesAt, type Draft, LIMITS, problems } from "./draft";
import styles from "./OpenForm.module.css";

interface Props {
  draft: Draft;
  onChange: (draft: Draft) => void;
  onOpen: () => void;
  busy: boolean;
  /** Why the last attempt was refused. */
  refused: string | null;
}

export function OpenForm({ draft, onChange, onOpen, busy, refused }: Props) {
  // A field is judged once it has been left or the form sent, not while first being typed.
  const [judged, setJudged] = useState<Partial<Record<keyof Draft, boolean>>>({});
  const wrong = problems(draft, Date.now() / 1000);

  const input = (key: keyof Draft) => {
    const tooLong = key in LIMITS && bytes(draft[key]) > LIMITS[key as keyof typeof LIMITS].max;
    return {
      name: key,
      value: draft[key],
      error: judged[key] || tooLong ? wrong[key] : undefined,
      onChange: (event: { target: { value: string } }) => onChange({ ...draft, [key]: event.target.value }),
      onBlur: () => draft[key] && setJudged((now) => ({ ...now, [key]: true })),
    };
  };
  // The contract counts bytes; nobody needs to know before space runs short.
  const room = (key: "question" | "win", hint: string) => {
    const left = LIMITS[key].max - bytes(draft[key]);
    return left < LIMITS[key].max / 4
      ? `Room for about ${Math.max(left, 0)} more letters, fewer with accents.`
      : hint;
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setJudged({ question: true, win: true, source: true, closes: true, level: true });
    const [first] = Object.keys(wrong);
    if (first) (event.currentTarget.elements.namedItem(first) as HTMLElement).focus();
    else onOpen();
  };

  const event = (
    <>
      <Field
        label="Question"
        hint={room("question", "One question with a yes or no answer.")}
        placeholder="Will the bridge open to traffic before June?"
        autoComplete="off"
        {...input("question")}
      />
      <TextArea
        label="What exactly makes YES win?"
        hint={room("win", "What has to happen, by when, and measured how.")}
        {...input("win")}
      />
      <div className={styles.fixed}>
        <h2>What if it is cancelled or late?</h2>
        <p>NO wins. So does every other case you did not name above.</p>
      </div>
      <Field
        label="Where will people check?"
        hint="A public page or publication that will show the result."
        autoComplete="off"
        {...input("source")}
      />
    </>
  );
  const price = (
    <>
      <Segmented
        label="Asset"
        value={draft.asset}
        onChange={(asset) => onChange({ ...draft, asset })}
        options={ASSETS.map((value) => ({ value, label: value }))}
      />
      <Field
        label="YES wins at this price or more"
        hint="In US dollars, at the moment betting closes."
        placeholder="100,000"
        inputMode="decimal"
        autoComplete="off"
        {...input("level")}
      />
    </>
  );

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <Segmented
        label="What is it about?"
        value={draft.kind === "price" ? "price" : "event"}
        onChange={(kind) => onChange({ ...draft, kind })}
        options={[
          { value: "event", label: "An event" },
          { value: "price", label: "A price" },
        ]}
      />
      {draft.kind === "price" ? price : event}
      <Field
        label="When does betting close?"
        type="datetime-local"
        hint={
          Number.isNaN(closesAt(draft.closes))
            ? "In your own time zone, at most 366 days from now."
            : `Closes ${absoluteDate(closesAt(draft.closes))}, your time.`
        }
        {...input("closes")}
      />
      <Notice title="Read it again before you sign">
        The question and rules cannot be changed later.{" "}
        {draft.kind === "price"
          ? "The mean price of three oracles decides."
          : "After closing anyone can answer from them, with a bond, and anyone who disagrees can double it."}
      </Notice>
      {refused && (
        <Notice kind="problem" title="The market was not opened">
          {refused}
        </Notice>
      )}
      <Button type="submit" busy={busy}>
        {busy ? "Opening the market" : "Open this market"}
      </Button>
    </form>
  );
}
