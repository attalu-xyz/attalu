import { Link } from "react-router";
import type { Market } from "../../exchange/exchange";
import { Button, buttonClass } from "../../ui/Button/Button";
import { Empty } from "../../ui/Empty/Empty";
import styles from "./MarketList.module.css";
import { MarketRow } from "./MarketRow";
import type { Show } from "./markets";

const NOTHING: Record<Show, string> = {
  open: "No market is open",
  waiting: "No market is waiting for a result",
  resolved: "No market is resolved yet",
};

interface Props {
  markets: Market[];
  show: Show;
  searching: boolean;
  onClear: () => void;
}

export function MarketList({ markets, show, searching, onClear }: Props) {
  if (markets.length)
    return (
      <ul className={styles.list}>
        {markets.map((market) => (
          <MarketRow key={market.id} market={market} status={show} />
        ))}
      </ul>
    );
  if (searching)
    return (
      <Empty
        title="Nothing here matches your search"
        action={
          <Button variant="quiet" onClick={onClear}>
            Clear the search
          </Button>
        }
      >
        Try fewer words. The numbers above count the matches in each list.
      </Empty>
    );
  return (
    <Empty
      title={NOTHING[show]}
      action={
        show === "open" && (
          <Link to="/new" className={buttonClass()}>
            Open a market
          </Link>
        )
      }
    />
  );
}
