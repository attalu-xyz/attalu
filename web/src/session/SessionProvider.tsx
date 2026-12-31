import { type ReactNode, useMemo, useState } from "react";
import type { Signer } from "../exchange/exchange";
import { EXIT } from "../vault/vault";
import { useServices } from "./services";
import type { Mode, Session } from "./session";
import { SessionContext } from "./useSession";
import { WalletPicker } from "./WalletPicker";
import { signerOf } from "./wallets";

/** Which wallet to come back to after a reload: its id and address, nothing secret. */
const KEPT = "wallet";

/** `mode` comes from whoever owns the switch. */
export function SessionProvider({ mode, children }: { mode: Mode; children: ReactNode }) {
  const { exchange, vault, recovery, passphrase, wallets, wallet: ready } = useServices();
  const [wallet, setWallet] = useState<Signer | null>(() => {
    if (ready) return ready;
    const { id, address } = JSON.parse(localStorage.getItem(KEPT) ?? "{}");
    const kept = wallets.find((w) => w.id === id);
    return kept ? signerOf(kept, address, passphrase) : null;
  });
  /** Ends the `connect` that opened the picker; null while it is closed. */
  const [choosing, setChoosing] = useState<{ done: () => void } | null>(null);
  function choose(next: Signer | null) {
    if (next) setWallet(next);
    choosing?.done();
    setChoosing(null);
  }

  const session = useMemo<Session>(
    () => ({
      mode,
      wallet,
      connect: async () => {
        if (ready) return setWallet(ready);
        // Closing the picker is no failure: there is just no wallet.
        await new Promise<void>((done) => setChoosing({ done }));
      },
      disconnect: () => {
        localStorage.removeItem(KEPT);
        setWallet(null);
      },
      async signerFor(marketId) {
        if (mode === "public") return wallet;
        // Asking must not create a secret: there is no hidden account before there is one.
        return recovery.exists() ? vault.account(marketId) : null;
      },
      async accounts() {
        if (mode === "public") return wallet ? [{ address: wallet.address, marketId: null }] : [];
        if (!recovery.exists()) return [];
        const ids = [EXIT, ...(await exchange.markets()).map((market) => market.id)];
        return Promise.all(
          ids.map(async (id) => ({ address: (await vault.account(id)).address, marketId: id })),
        );
      },
    }),
    [mode, wallet, exchange, vault, recovery, ready],
  );

  return (
    <SessionContext value={session}>
      {children}
      <WalletPicker
        wallets={wallets}
        open={choosing !== null}
        onClose={() => choose(null)}
        onPick={(picked, address) => {
          localStorage.setItem(KEPT, JSON.stringify({ id: picked.id, address }));
          choose(signerOf(picked, address, passphrase));
        }}
      />
    </SessionContext>
  );
}
