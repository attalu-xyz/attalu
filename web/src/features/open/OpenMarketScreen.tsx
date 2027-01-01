import { useState } from "react";
import { useNavigate } from "react-router";
import { useAction } from "../../session/queries";
import { PageHeader } from "../../ui/PageHeader/PageHeader";
import { toast } from "../../ui/Toaster/toast";
import { clearDraft, type Draft, loadDraft, saveDraft, toNewMarket } from "./draft";
import { Gate } from "./Gate";
import { OpenForm } from "./OpenForm";
import styles from "./OpenMarketScreen.module.css";
import { Preview } from "./Preview";

export function OpenMarketScreen() {
  const [draft, setDraft] = useState(loadDraft);
  const open = useAction("open");
  const navigate = useNavigate();

  const change = (next: Draft) => {
    setDraft(next);
    saveDraft(next);
  };
  const send = async () => {
    const outcome = await open.run(toNewMarket(draft));
    if (!outcome.ok) return;
    clearDraft();
    toast("Market opened");
    navigate(`/m/${outcome.value}`);
  };

  return (
    <>
      <PageHeader
        variant="slim"
        title="Open a market"
        lead="Ask a yes-or-no question and write down how it is decided."
      />
      <div className={`wrap ${styles.columns}`}>
        <div className={styles.gate}>
          <Gate />
        </div>
        <OpenForm draft={draft} onChange={change} onOpen={send} busy={open.busy} refused={open.error} />
        <Preview draft={draft} />
      </div>
    </>
  );
}
