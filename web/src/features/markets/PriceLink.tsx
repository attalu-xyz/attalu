import { Link } from "react-router";
import type { Side } from "../../exchange/exchange";
import { buttonClass } from "../../ui/Button/Button";
import { cents } from "../../ui/format";

/** Leads to the market with the side chosen, also when nobody offers it: one can still name a price. */
export function PriceLink(props: { id: number; side: Side; price: number | null; question: string }) {
  const { id, side, price, question } = props;
  return (
    <Link to={`/m/${id}?side=${side}`} className={buttonClass(price === null ? "quiet" : side)}>
      {price === null ? `${side === "yes" ? "Yes" : "No"}: No offers` : `Buy ${side} ${cents(price)}`}
      <span className="visually-hidden">, {question}</span>
    </Link>
  );
}
