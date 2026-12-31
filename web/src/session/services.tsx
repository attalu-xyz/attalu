/** The adapters, chosen once when the app starts. Nothing else constructs them. */
import { Keypair } from "@stellar/stellar-sdk";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { chainExchange } from "../exchange/chain";
import { chainClient } from "../exchange/chain-invoke";
import { type Exchange, ExchangeError, type Signer } from "../exchange/exchange";
import { demoWorld } from "../exchange/seed";
import { Notice } from "../ui/Notice/Notice";
import { chainVault, keySigner } from "../vault/chain";
import { localRecovery, memoryVault, type VaultStep } from "../vault/memory";
import { createProver } from "../vault/prover/client";
import { phraseRecovery } from "../vault/recovery";
import type { Recovery, Vault } from "../vault/vault";
import { connectFreighter } from "./freighter";
import { NotReady } from "./refusals";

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

/** The network of `scripts/local.sh`, the only one a key from the environment may sign for. */
const LOCAL = "Standalone Network ; February 2017";

/** Test money for the fees of a hidden account. The request says nothing but its address. */
function friendbot(url: string | undefined) {
  return async (address: string) => {
    if (!url) {
      throw new NotReady(
        "A private bet needs free test money for its fees, and this app has no source of it. Nothing was sent.",
      );
    }
    const quiet = { credentials: "omit", referrerPolicy: "no-referrer" } as const;
    const answer = await fetch(`${url}?addr=${address}`, quiet).catch((cause) => {
      throw new ExchangeError("offline", { cause });
    });
    if (!answer.ok) throw new ExchangeError("offline");
  };
}

/** Null without every address of a deployment. */
function chainServices(): Services | null {
  const rpcUrl = import.meta.env.VITE_RPC_URL;
  const passphrase = import.meta.env.VITE_NETWORK_PASSPHRASE;
  const tokenId = import.meta.env.VITE_TOKEN_ID;
  const marketId = import.meta.env.VITE_MARKET_ID;
  const vaultId = import.meta.env.VITE_VAULT_ID;
  if (!rpcUrl || !passphrase || !tokenId || !marketId || !vaultId) return null;

  const network = { rpcUrl, passphrase };
  const recovery = phraseRecovery(localStorage, `recovery:${JSON.stringify([passphrase, vaultId])}`);
  const vault = chainVault({
    chain: chainClient(network),
    passphrase,
    vaultId,
    prover: createProver(),
    recovery,
    storage: localStorage,
    payFees: friendbot(import.meta.env.VITE_FRIENDBOT_URL),
  });
  let connectWallet = () => connectFreighter(passphrase);
  // For tests without an extension. A production build drops this block, and the key with it.
  if (import.meta.env.DEV && passphrase === LOCAL) {
    const secret = import.meta.env.VITE_DEV_WALLET_SECRET;
    if (secret) connectWallet = async () => keySigner(Keypair.fromSecret(secret), passphrase);
  }
  const exchange = chainExchange({ ...network, marketId, tokenId });
  return { demo: false, exchange, vault, recovery, wallet: null, connectWallet };
}

let chosen: Promise<Services> | undefined;
async function choose(): Promise<Services> {
  const query = new URLSearchParams(location.search);
  // Links inside the app drop the query, and a reload must not end the demo.
  if (query.has("demo")) sessionStorage.setItem("demo", query.get("demo") ?? "");
  else query.set("demo", sessionStorage.getItem("demo") ?? "");
  if (sessionStorage.getItem("demo") !== null || import.meta.env.VITE_DEMO) return demoServices(query);
  const services = chainServices();
  if (services) return services;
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
