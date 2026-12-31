import { Button } from "../ui/Button/Button";
import { Notice } from "../ui/Notice/Notice";
import { toast } from "../ui/Toaster/toast";
import { useAction } from "./queries";
import { useServices } from "./services";

/** Money to try the app with. Nothing where the network has no such source. */
export function TestDollars() {
  const { testDollars } = useServices();
  const get = useAction("testDollars");
  if (!testDollars) return null;
  return (
    <>
      <Button
        variant="quiet"
        busy={get.busy}
        onClick={() => get.run().then((r) => r.ok && toast("$1,000 of test dollars is in your wallet."))}
      >
        Get $1,000 of test dollars
      </Button>
      {get.error && <Notice kind="problem">{get.error}</Notice>}
    </>
  );
}
