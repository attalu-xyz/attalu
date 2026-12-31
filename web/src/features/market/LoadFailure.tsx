import { Button } from "../../ui/Button/Button";
import { Notice } from "../../ui/Notice/Notice";
import { Skeleton } from "../../ui/Skeleton/Skeleton";

/** Where content is not there yet: still loading, or failed with a way to try again. */
export function LoadFailure({
  failed,
  onRetry,
  what,
}: {
  failed: boolean;
  onRetry: () => void;
  what: string;
}) {
  if (!failed) return <Skeleton lines={6} />;
  return (
    <Notice
      kind="problem"
      title={`Could not load ${what}`}
      action={
        <Button variant="quiet" onClick={onRetry}>
          Try again
        </Button>
      }
    >
      Check your connection.
    </Notice>
  );
}
