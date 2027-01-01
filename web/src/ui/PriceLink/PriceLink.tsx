import { Link } from "react-router";
import { buttonClass } from "../Button/Button";
import { cents } from "../format";

/** Leads to the market with the side chosen. */
export function PriceLink(props: { id: number; side: "yes" | "no"; price: number; question: string }) {
  const { id, side, price, question } = props;
  return (
    <Link to={`/m/${id}?side=${side}`} className={buttonClass(`${side}-soft`)}>
      {`Buy ${side} ${cents(price)}`}
      <span className="visually-hidden">, {question}</span>
    </Link>
  );
}
