import type { ReactNode } from "react";
import { ModeProvider, useMode } from "../mode/ModeProvider";
import { SessionProvider } from "../session/SessionProvider";
import { ServicesProvider } from "../session/services";

function ModeSession({ children }: { children: ReactNode }) {
  return <SessionProvider mode={useMode().mode}>{children}</SessionProvider>;
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ModeProvider>
      <ServicesProvider>
        <ModeSession>{children}</ModeSession>
      </ServicesProvider>
    </ModeProvider>
  );
}
