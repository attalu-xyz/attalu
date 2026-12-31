import { useTrades } from "../../session/queries";
import { Empty } from "../../ui/Empty/Empty";
import { ChanceChart } from "./ChanceChart";
import { LoadFailure } from "./LoadFailure";
import { TradeTable } from "./TradeTable";

export function History({ marketId }: { marketId: number }) {
  const { data, isError, refetch } = useTrades(marketId);
  return (
    <section aria-labelledby="history">
      <h2 id="history">Chance of YES, trade by trade</h2>
      {data?.length ? (
        <>
          <ChanceChart trades={data} />
          <TradeTable trades={data} />
        </>
      ) : data ? (
        <Empty title="No recent trades">The line starts with the next trade.</Empty>
      ) : (
        <LoadFailure failed={isError} onRetry={refetch} what="the trades" />
      )}
    </section>
  );
}
