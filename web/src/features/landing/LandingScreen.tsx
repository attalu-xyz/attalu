import { Closing } from "./Closing";
import { ExampleBet } from "./ExampleBet";
import { Hero } from "./Hero";
import { KnowFirst } from "./KnowFirst";
import { OpenNow } from "./OpenNow";
import { PrivateBet } from "./PrivateBet";
import { UnderTheHood } from "./UnderTheHood";

export function LandingScreen() {
  return (
    <>
      <Hero />
      <OpenNow />
      <ExampleBet />
      <PrivateBet />
      <UnderTheHood />
      <KnowFirst />
      <Closing />
    </>
  );
}
