/** The adapters, chosen once when the app starts. Nothing else constructs them. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { type Exchange, ExchangeError, type Signer } from "../exchange/exchange";
import { demoWorld } from "../exchange/seed";
import { Notice } from "../ui/Notice/Notice";
import { localRecovery, memoryVault, type VaultStep } from "../vault/memory";
import type { Recovery, Vault } from "../vault/vault";

export interface Services {
  /** Pretend money and invented markets; the app must say so on screen. */
  demo: boolean;
  exchange: Exchange;
  vault: Vault;
  recovery: Recovery;
  connectWallet(): Promise<Signer>;
  /** Connected from the start, as in the demo. */
  wallet: Signer | null;
}

const STEP_MS: Record<VaultStep, number> = { deposit: 1500, proving: 3000, sending: 2000 };
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/**
 * `?demo` is the demo, `?demo=admin` signs in as the admin, and `&fail=deposit|proving|sending`
 * (repeatable) makes that vault step fail the first time.
 */
async function demoServices(query: URLSearchParams): Promise<Services> {
  const { exchange, admin, me } = await demoWorld(250);
  const recovery = localRecovery(localStorage, "demo:recovery");
  const vault = memoryVault({ exchange, recovery, wait: (step) => sleep(STEP_MS[step]) });
  for (const step of query.getAll("fail")) vault.failNext(step as VaultStep);
  const wallet = query.get("demo") === "admin" ? admin : me;
  return { demo: true, exchange, vault, recovery, wallet, connectWallet: async () => wallet };
}

let chosen: Promise<Services> | undefined;
async function choose(): Promise<Services> {
  const query = new URLSearchParams(location.search);
  // Links inside the app drop the query, and a reload must not end the demo.
  if (query.has("demo")) sessionStorage.setItem("demo", query.get("demo") ?? "");
  else query.set("demo", sessionStorage.getItem("demo") ?? "");
  if (sessionStorage.getItem("demo") !== null || import.meta.env.VITE_DEMO) return demoServices(query);
  // The chain adapters plug in here, with `connectFreighter` from ./freighter as `connectWallet`.
  throw new Error(
    "This app is not configured for a network yet. Add ?demo to the address to try it with pretend money.",
  );
}

const Context = createContext<Services | null>(null);

export function useServices(): Services {
  const services = useContext(Context);
  if (!services) throw new Error("useServices needs a ServicesProvider above it");
  return services;
}

const client = () => {
  const retry = (failures: number, error: unknown) =>
    failures < 2 && error instanceof ExchangeError && error.refusal === "offline";
  return new QueryClient({
    // Others trade while one looks. "always": the memory adapter works without a connection.
    defaultOptions: {
      queries: { retry, refetchInterval: 10_000, networkMode: "always" },
      mutations: { networkMode: "always" },
    },
  });
};

/** Also provides the query client. Tests pass their own `services`. */
export function ServicesProvider({ children, services }: { children: ReactNode; services?: Services }) {
  const [ready, setReady] = useState(services);
  const [failure, setFailure] = useState<string>();
  const [queries] = useState(client);
  useEffect(() => {
    if (services) return;
    chosen ??= choose();
    chosen.then(setReady, (error: Error) => setFailure(error.message));
  }, [services]);
  if (failure) {
    return (
      <main className="wrap" style={{ paddingBlock: "var(--s7)" }}>
        <Notice kind="problem" title="Nothing to connect to">
          {failure}
        </Notice>
      </main>
    );
  }
  if (!ready) return null;
  return (
    <Context value={ready}>
      <QueryClientProvider client={queries}>{children}</QueryClientProvider>
    </Context>
  );
}
