/** The wallets people bring. The library of each is loaded only when somebody picks it. */
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import { ExchangeError, type Signer } from "../exchange/exchange";
import { NotReady } from "./refusals";

export interface Wallet {
  id: string;
  name: string;
  about: string;
  /** Asks the person for an address. */
  connect(): Promise<string>;
  sign(transactionXdr: string, address: string): Promise<string>;
}

/** What the xBull extension puts on the page. Its npm package is AGPL, so this app does without. */
interface XBull {
  getAddress(): Promise<{ address: string } | { error: unknown }>;
  signTransaction(params: {
    xdr: string;
    opts: { networkPassphrase: string; address: string };
  }): Promise<{ signedTxXdr: string } | { error: unknown }>;
}
declare global {
  interface Window {
    xBullSDK?: XBull;
  }
}

/** Code of "the person said no" in SEP-43, which all three follow. */
const DECLINED = -4;

function refuse(cause: unknown): never {
  if (cause instanceof NotReady || cause instanceof ExchangeError) throw cause;
  const code = (cause as { code?: number } | null)?.code;
  throw new ExchangeError(code === DECLINED ? "declined" : "unknown", { cause });
}
function unwrap<T extends object>(answer: T | { error: unknown }): T {
  if ("error" in answer && answer.error) refuse(answer.error);
  return answer as T;
}

function varial(networkPassphrase: string): Wallet {
  const load = () => import("@stellar/varial-sdk");
  return {
    id: "varial",
    name: "Varial",
    about: "Browser extension, called Freighter until 2026.",
    async connect() {
      const { isConnected, requestAccess, getNetworkDetails } = await load();
      if (!(await isConnected()).isConnected) {
        throw new NotReady("Varial is not installed. Get it at varialwallet.com, then reload this page.");
      }
      const { address } = unwrap(await requestAccess());
      const at = unwrap(await getNetworkDetails());
      if (at.networkPassphrase !== networkPassphrase) {
        throw new NotReady(
          `Varial is on ${at.network}, this app on "${networkPassphrase}". Switch it in Varial, then connect again.`,
        );
      }
      return address;
    },
    async sign(transactionXdr, address) {
      const { signTransaction } = await load();
      return unwrap(await signTransaction(transactionXdr, { networkPassphrase, address })).signedTxXdr;
    },
  };
}

function xbull(networkPassphrase: string): Wallet {
  const sdk = () => {
    if (!window.xBullSDK) {
      throw new NotReady("xBull is not installed. Get it at xbull.app, then reload this page.");
    }
    return window.xBullSDK;
  };
  return {
    id: "xbull",
    name: "xBull",
    about: "Browser extension.",
    connect: async () => unwrap(await sdk().getAddress()).address,
    sign: async (xdr, address) =>
      unwrap(await sdk().signTransaction({ xdr, opts: { networkPassphrase, address } })).signedTxXdr,
  };
}

function albedo(network: "public" | "testnet"): Wallet {
  const load = async () => (await import("@albedo-link/intent")).default;
  return {
    id: "albedo",
    name: "Albedo",
    about: "Opens albedo.link in a window. Nothing to install.",
    connect: async () => (await (await load()).publicKey({})).pubkey,
    sign: async (xdr, pubkey) => (await (await load()).tx({ xdr, pubkey, network })).signed_envelope_xdr,
  };
}

export function walletsFor(passphrase: string): Wallet[] {
  const all = [varial(passphrase), xbull(passphrase)];
  if (passphrase === Networks.TESTNET) all.push(albedo("testnet"));
  if (passphrase === Networks.PUBLIC) all.push(albedo("public"));
  return all;
}

export function signerOf(wallet: Wallet, address: string, passphrase: string): Signer {
  return {
    address,
    async sign(transactionXdr) {
      const signed = await wallet.sign(transactionXdr, address).catch(refuse);
      // A wallet may since have moved to another account or network, which the node would only call invalid.
      const transaction = TransactionBuilder.fromXDR(signed, passphrase);
      const key = Keypair.fromPublicKey(address);
      if (!transaction.signatures.some((s) => key.verify(transaction.hash(), s.signature))) {
        throw new ExchangeError("wrong-signer");
      }
      return signed;
    },
  };
}
