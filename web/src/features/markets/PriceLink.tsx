import { Link } from "react-router";
import type { Side } from "../../exchange/exchange";
import { buttonClass } from "../../ui/Button/Button";
import { cents } from "../../ui/format";

/** Leads to the market with the side chosen. */
export function PriceLink(props: { id: number; side: Side; price: number; question: string }) {
  const { id, side, price, question } = props;
  return (
    <Link to={`/m/${id}?side=${side}`} className={buttonClass(`${side}-soft`)}>
      {`Buy ${side} ${cents(price)}`}
      <span className="visually-hidden">, {question}</span>
    </Link>
  );
}
