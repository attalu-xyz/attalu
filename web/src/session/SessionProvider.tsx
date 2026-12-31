import { type ReactNode, useMemo, useState } from "react";
import { useServices } from "./services";
import type { Mode, Session } from "./session";
import { SessionContext } from "./useSession";

/** `mode` comes from whoever owns the switch. */
export function SessionProvider({ mode, children }: { mode: Mode; children: ReactNode }) {
  const { exchange, vault, recovery, connectWallet, wallet: ready } = useServices();
  const [wallet, setWallet] = useState(ready);

  const session = useMemo<Session>(
    () => ({
      mode,
      wallet,
      connect: async () => setWallet(await connectWallet()),
      disconnect: () => setWallet(null),
      async signerFor(marketId) {
        if (mode === "public") return wallet;
        // Asking must not create a secret: there is no hidden account before there is one.
        return recovery.exists() ? vault.account(marketId) : null;
      },
      async accounts() {
        if (mode === "public") return wallet ? [{ address: wallet.address, marketId: null }] : [];
        if (!recovery.exists()) return [];
        const markets = await exchange.markets();
        return Promise.all(
          markets.map(async ({ id }) => ({ address: (await vault.account(id)).address, marketId: id })),
        );
      },
    }),
    [mode, wallet, exchange, vault, recovery, connectWallet],
  );

  return <SessionContext value={session}>{children}</SessionContext>;
}
