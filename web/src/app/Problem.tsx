import { isRouteErrorResponse, Link, useRouteError } from "react-router";
import { buttonClass } from "../ui/Button/Button";
import { PageHeader } from "../ui/PageHeader/PageHeader";

export function NotFound() {
  return (
    <PageHeader variant="slim" title="Nothing here" lead="The page you asked for does not exist.">
      <Link to="/markets" className={buttonClass()}>
        See the markets
      </Link>
    </PageHeader>
  );
}

/** A screen that failed to load or threw while rendering. */
export function ErrorScreen() {
  const error = useRouteError();
  if (isRouteErrorResponse(error) && error.status === 404) return <NotFound />;
  console.error(error);
  return (
    <PageHeader
      variant="slim"
      title="This page broke"
      lead="Check your connection, then load it again. Your money is not affected."
    >
      <button type="button" className={buttonClass()} onClick={() => location.reload()}>
        Load again
      </button>
    </PageHeader>
  );
}
