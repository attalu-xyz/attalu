import { useState } from "react";
import { explain } from "../session/refusals";
import { TestDollars } from "../session/TestDollars";
import { useSession } from "../session/useSession";
import { Button } from "../ui/Button/Button";
import { Sheet } from "../ui/Sheet/Sheet";
import { toast } from "../ui/Toaster/toast";
import { Who } from "../ui/Who/Who";

export function Account() {
  const { mode, wallet, connect, disconnect } = useSession();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!wallet)
    return (
      <Button
        variant="quiet"
        busy={busy}
        onClick={() => {
          setBusy(true);
          connect()
            .catch((error) => toast(explain(error), "problem"))
            .finally(() => setBusy(false));
        }}
      >
        Connect
      </Button>
    );

  return (
    <>
      <Button variant="quiet" onClick={() => setOpen(true)}>
        {/* Private mode keeps the address off the screen, and out of screenshots. */}
        {mode === "private" ? "Wallet" : `${wallet.address.slice(0, 4)}…${wallet.address.slice(-4)}`}
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Your wallet">
        <Who address={wallet.address} />
        <TestDollars />
        <Button
          variant="quiet"
          onClick={() => {
            setOpen(false);
            disconnect();
          }}
        >
          Disconnect
        </Button>
      </Sheet>
    </>
  );
}
