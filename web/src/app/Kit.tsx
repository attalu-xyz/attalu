import { useState } from "react";
import { Button } from "../ui/Button/Button";
import { Empty } from "../ui/Empty/Empty";
import { Field } from "../ui/Field/Field";
import { absoluteDate, cents, dollars, relativeDate } from "../ui/format";
import { Notice } from "../ui/Notice/Notice";
import { Odds } from "../ui/Odds/Odds";
import { PageHeader } from "../ui/PageHeader/PageHeader";
import { Segmented } from "../ui/Segmented/Segmented";
import { Sheet } from "../ui/Sheet/Sheet";
import { Skeleton } from "../ui/Skeleton/Skeleton";
import { StepInput } from "../ui/StepInput/StepInput";
import { Steps } from "../ui/Steps/Steps";
import { Tabs } from "../ui/Tabs/Tabs";
import { TextArea } from "../ui/TextArea/TextArea";
import { toast } from "../ui/Toaster/toast";
import { Who } from "../ui/Who/Who";
import styles from "./Kit.module.css";

const ADDRESS = "GBXQ4JZ7N2K8M5RTVW3YHCEFA6PDL9SU2QJXKMNBVCZ7YTRE4WQ7F3KD";
const CLOSES = 1_800_000_000;

/** Every piece, for looking at. Development only. */
export function Kit() {
  const [side, setSide] = useState<"yes" | "no">("yes");
  const [amount, setAmount] = useState(30);
  const [open, setOpen] = useState(false);
  return (
    <>
      <PageHeader
        title="Will the next SCF round fund more than 30 projects?"
        lead="Every piece the screens are built from."
      >
        <Button onClick={() => setOpen(true)}>Open the ticket</Button>
        <Button variant="quiet" onClick={() => toast("Order placed")}>
          Say it worked
        </Button>
        <Button variant="quiet" onClick={() => toast("The network did not answer", "problem")}>
          Say it failed
        </Button>
      </PageHeader>
      <div className={`wrap ${styles.grid}`}>
        <section>
          <h2>Chance and account</h2>
          <Odds chance={62} size="l" />
          <Odds chance={8} />
          <Odds chance={null} />
          <p>
            Opened by <Who address={ADDRESS} />
          </p>
          <p>
            Bettor <Who address={null} />
          </p>
          <p>
            Closes {absoluteDate(CLOSES)}, {relativeDate(CLOSES)}. Balance {dollars(1_234_500_000n)}.
          </p>
        </section>
        <section>
          <h2>Buttons</h2>
          <div className={styles.row}>
            <Button variant="yes">Buy yes {cents(62)}</Button>
            <Button variant="no">Buy no {cents(39)}</Button>
          </div>
          <div className={styles.row}>
            <Button>Open a market</Button>
            <Button variant="quiet">Cancel</Button>
            <Button busy>Sending</Button>
            <Button disabled>Closed</Button>
          </div>
          <Segmented
            label="Side"
            value={side}
            onChange={setSide}
            options={[
              { value: "yes", label: "Yes" },
              { value: "no", label: "No" },
            ]}
          />
        </section>
        <section>
          <h2>Inputs</h2>
          <Field label="Question" hint="A yes or no question." placeholder="Will it happen?" />
          <Field label="Source" error="Say where the result will be read." />
          <TextArea label="Rules" hint="When exactly does YES win?" />
          <StepInput
            label="Amount"
            value={amount}
            onChange={setAmount}
            min={10}
            max={500}
            step={10}
            prefix="$"
          />
        </section>
        <section>
          <h2>Notices</h2>
          <Notice title="Hidden does not mean invisible">
            The size, time and price of the bet are public.
          </Notice>
          <Notice kind="warning" title="Hiding is weak">
            Only 12 deposits ever made, yours included.
          </Notice>
          <Notice
            kind="problem"
            title="Lost the connection"
            action={<Button variant="quiet">Try again</Button>}
          >
            Nothing was sent.
          </Notice>
        </section>
        <section>
          <h2>Steps</h2>
          <Steps
            onRetry={() => toast("Trying again")}
            steps={[
              { label: "Prove the first note", state: "done" },
              { label: "Send it", state: "now", detail: "Usually a few seconds." },
              { label: "Move the second note", state: "failed", detail: "The network did not answer." },
              { label: "Place the bet", state: "todo" },
            ]}
          />
        </section>
        <section>
          <h2>Lists</h2>
          <Tabs
            label="Markets"
            tabs={[
              { id: "open", label: "Open", content: <Skeleton /> },
              { id: "waiting", label: "Waiting", content: <p>Two markets wait for a result.</p> },
              { id: "resolved", label: "Resolved", content: <p>Nothing resolved yet.</p> },
            ]}
          />
          <Empty title="No tickets yet" action={<Button>See the markets</Button>}>
            Tickets you buy show up here.
          </Empty>
        </section>
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} title="Buy yes">
        <StepInput label="Tickets" value={amount} onChange={setAmount} min={1} />
        <p>
          You pay {dollars(BigInt(amount) * 6_200_000n)}. You get {dollars(BigInt(amount) * 10_000_000n)} if
          right.
        </p>
        <Button variant="yes" onClick={() => setOpen(false)}>
          Buy at {cents(62)}
        </Button>
      </Sheet>
    </>
  );
}
