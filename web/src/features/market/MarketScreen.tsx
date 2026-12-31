import { Link, useParams } from "react-router";
import { ExchangeError } from "../../exchange/exchange";
import { useMarket } from "../../session/queries";
import { buttonClass } from "../../ui/Button/Button";
import { PageHeader } from "../../ui/PageHeader/PageHeader";
import { LoadFailure } from "./LoadFailure";
import { MarketView } from "./MarketView";

export function MarketScreen() {
  const id = Number(useParams().id);
  const { data, error, dataUpdatedAt, refetch } = useMarket(id);
  if (data) return <MarketView key={data.id} market={data} at={dataUpdatedAt / 1000} />;

  if (error instanceof ExchangeError && error.refusal === "not-found") {
    return (
      <PageHeader title="No such market" lead="The address may be wrong.">
        <Link to="/markets" className={buttonClass()}>
          See the markets
        </Link>
      </PageHeader>
    );
  }
  return (
    <>
      <PageHeader title="Market" />
      <div className="wrap" style={{ paddingTop: "var(--s6)" }}>
        <LoadFailure failed={!!error} onRetry={refetch} what="this market" />
      </div>
    </>
  );
}
