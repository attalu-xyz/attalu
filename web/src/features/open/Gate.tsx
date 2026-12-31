import { useAction } from "../../session/queries";
import { useSession } from "../../session/useSession";
import { Button } from "../../ui/Button/Button";
import { Notice } from "../../ui/Notice/Notice";

/** What stands in the way of signing, said before anything is typed. */
export function Gate() {
  const { mode, wallet } = useSession();
  const connect = useAction("connect");

  if (mode === "private")
    return (
      <Notice kind="warning" title="Markets are opened in public">
        Your wallet signs a new market, for all to see. Switch to public to open one. What you write here is
        kept.
      </Notice>
    );
  if (wallet) return null;
  return (
    <Notice
      title="Connect your wallet to open a market"
      action={
        <Button variant="quiet" busy={connect.busy} onClick={() => connect.run()}>
          Connect wallet
        </Button>
      }
    >
      {connect.error ?? "Your wallet signs the new market. You can write it first."}
    </Notice>
  );
}
