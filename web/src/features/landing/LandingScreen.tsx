import { ExampleBet } from "./ExampleBet";
import { Hero } from "./Hero";
import { KnowFirst } from "./KnowFirst";
import { OpenNow } from "./OpenNow";
import { PrivateBet } from "./PrivateBet";

export function LandingScreen() {
  return (
    <>
      <Hero />
      <ExampleBet />
      <PrivateBet />
      <OpenNow />
      <KnowFirst />
    </>
  );
}
