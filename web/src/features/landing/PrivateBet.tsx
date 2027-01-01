import { PrivateRoad } from "../../ui/PrivateRoad/PrivateRoad";
import { Either } from "./Either";
import { Section } from "./Section";

export function PrivateBet() {
  return (
    <Section
      id="how"
      band="night"
      eyebrow="Private mode"
      title="How a private bet works"
      lede={
        <Either
          day="Cover the sun and your bets take this road."
          night="You are in private. Your bets take this road."
        />
      }
    >
      <PrivateRoad />
    </Section>
  );
}
