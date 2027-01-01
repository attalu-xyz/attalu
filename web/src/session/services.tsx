/** The adapters, chosen once when the app starts. Nothing else constructs them. */
import { Address, Keypair } from "@stellar/stellar-sdk";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { chainExchange } from "../exchange/chain";
import { chainClient } from "../exchange/chain-invoke";
import { DOLLAR, type Exchange, ExchangeError, type Signer } from "../exchange/exchange";
import { demoWorld } from "../exchange/seed";
import { Notice } from "../ui/Notice/Notice";
import { chainVault, keySigner } from "../vault/chain";
import { localRecovery, memoryVault, type VaultStep } from "../vault/memory";
import { createProver } from "../vault/prover/client";
import { phraseRecovery } from "../vault/recovery";
import { relayerClient } from "../vault/relayer";
import type { Recovery, Vault } from "../vault/vault";
import { NotReady } from "./refusals";
import { type Wallet, walletsFor } from "./wallets";

export interface Services {
  /** Pretend money and invented markets; the app must say so on screen. */
  demo: boolean;
  exchange: Exchange;
  vault: Vault;
  recovery: Recovery;
  /** The network that `wallets` sign for. */
  passphrase: string;
  /** To choose from; none in the demo. */
  wallets: Wallet[];
  /** The demo connects without asking. */
  wallet: Signer | null;
  /** Puts $1,000 of test money in a wallet; null where there is no source of it. */
  testDollars: ((who: Signer) => Promise<unknown>) | null;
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
  const testDollars = async (who: Signer) => exchange.mint(who.address, 1000n * DOLLAR);
  return { demo: true, exchange, vault, recovery, passphrase: "", wallets: [], wallet, testDollars };
}

/** The network of `scripts/local.sh`, the only one a key from the environment may sign for. */
const LOCAL = "Standalone Network ; February 2017";

/**
 * Test money for fees. The request says nothing but the address. Friendbot answers before our node
 * has the account, so this waits until `find` does.
 */
export function friendbot(url: string | undefined, find: (address: string) => Promise<unknown>) {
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
    for (let left = 30; ; left--) {
      try {
        return void (await find(address));
      } catch (cause) {
        if (!left) throw new ExchangeError("offline", { cause });
        await sleep(500);
      }
    }
  };
}

/** Null without every address of a deployment. */
function chainServices(): Services | null {
  const rpcUrl = import.meta.env.VITE_RPC_URL;
  const passphrase = import.meta.env.VITE_NETWORK_PASSPHRASE;
  const tokenId = import.meta.env.VITE_TOKEN_ID;
  const marketId = import.meta.env.VITE_MARKET_ID;
  const vaultId = import.meta.env.VITE_VAULT_ID;
  const accountsId = import.meta.env.VITE_ACCOUNTS_ID;
  if (!rpcUrl || !passphrase || !tokenId || !marketId || !vaultId || !accountsId) return null;

  const network = { rpcUrl, passphrase };
  const recovery = phraseRecovery(localStorage, `recovery:${JSON.stringify([passphrase, vaultId])}`);
  const chain = chainClient(network);
  const payFees = friendbot(import.meta.env.VITE_FRIENDBOT_URL, (who) => chain.server.getAccount(who));
  const relayerUrl = import.meta.env.VITE_RELAYER_URL;
  const exchange = chainExchange({ ...network, marketId, tokenId });
  const vault = chainVault({
    chain,
    passphrase,
    vaultId,
    accountsId,
    prover: createProver(),
    recovery,
    storage: localStorage,
    payFees,
    relayer: relayerUrl ? relayerClient(relayerUrl, passphrase, chain.sequenceOf) : undefined,
    balance: async (who, id) => (await exchange.account(who, id)).balance,
  });
  const faucetId = import.meta.env.VITE_FAUCET_ID;
  const testDollars = async (who: Signer) => {
    // A new wallet has nothing to pay the fee with.
    if ((await chain.sequenceOf(who.address)) === null) await payFees(who.address);
    return chain.invoke(who, faucetId, "drip", [new Address(who.address).toScVal()]);
  };
  const wallets = walletsFor(passphrase);
  // For trying the app without an extension. A production build drops this block, and the key with it.
  if (import.meta.env.DEV && passphrase === LOCAL && import.meta.env.VITE_DEV_WALLET_SECRET) {
    const person = keySigner(Keypair.fromSecret(import.meta.env.VITE_DEV_WALLET_SECRET), passphrase);
    wallets.push({
      id: "test-person",
      name: "Test person",
      about: "An account made for this local network. Nothing to install.",
      connect: async () => person.address,
      sign: person.sign,
    });
  }
  return {
    demo: false,
    exchange,
    vault,
    recovery,
    passphrase,
    wallets,
    wallet: null,
    testDollars: faucetId ? testDollars : null,
  };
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
  throw new Error("This app is not configured for a network yet.");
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
          {failure} {/* A full load: the services are chosen once. */}
          <a href="/?demo">Try it with pretend money</a>.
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
