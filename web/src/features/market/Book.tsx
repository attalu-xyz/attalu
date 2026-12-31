import type { Side } from "../../exchange/exchange";
import { useBook } from "../../session/queries";
import { Segmented } from "../../ui/Segmented/Segmented";
import { LoadFailure } from "./LoadFailure";
import type { Action } from "./money";
import { OrderBook } from "./OrderBook";

interface Props {
  marketId: number;
  side: Side;
  onSide: (side: Side) => void;
  onPick: (action: Action, price: number) => void;
}

export function Book({ marketId, side, onSide, onPick }: Props) {
  const { data, isError, refetch } = useBook(marketId, side);
  return (
    <section aria-labelledby="book">
      <h2 id="book">Order book</h2>
      <Segmented
        label="Order book side"
        value={side}
        onChange={onSide}
        options={[
          { value: "yes", label: "Yes" },
          { value: "no", label: "No" },
        ]}
      />
      {data ? (
        <OrderBook book={data} side={side} onPick={onPick} />
      ) : (
        <LoadFailure failed={isError} onRetry={refetch} what="the order book" />
      )}
    </section>
  );
}
