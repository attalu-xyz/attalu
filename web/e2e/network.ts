/** The network a test runs on: the local one, or with NETWORK=testnet the public test network. */
import { existsSync, readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { type Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";

const testnet = process.env.NETWORK === "testnet";
const file = new URL(testnet ? "../.env.testnet" : "../.env.local", import.meta.url);
const settings: Record<string, string | undefined> = Object.fromEntries(
  (existsSync(file) ? readFileSync(file, "utf8") : "")
    .split("\n")
    .filter((line) => line.startsWith("VITE_"))
    .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
);

export const network = {
  /** False without a deployment. The app under test must run with the same settings. */
  ready: !!settings.VITE_FAUCET_ID,
  testnet,
  passphrase: testnet ? Networks.TESTNET : "Standalone Network ; February 2017",
  rpcUrl: settings.VITE_RPC_URL as string,
  friendbot: settings.VITE_FRIENDBOT_URL as string,
  relayerUrl: (process.env.VITE_RELAYER_URL ?? settings.VITE_RELAYER_URL) as string,
  marketId: settings.VITE_MARKET_ID as string,
  oracleId: settings.VITE_ORACLE_ID as string,
  tokenId: settings.VITE_TOKEN_ID as string,
  vaultId: settings.VITE_VAULT_ID as string,
  accountsId: settings.VITE_ACCOUNTS_ID as string,
  faucetId: settings.VITE_FAUCET_ID as string,
};
if (network.ready && settings.VITE_NETWORK_PASSPHRASE !== network.passphrase) {
  throw new Error("only the local network and the test network");
}

/**
 * Puts a stand-in for the xBull extension on the page. It answers like xBull's and signs for real;
 * the app cannot tell the difference. The returned switch makes it decline.
 */
export async function standInWallet(page: Page, key: Keypair) {
  const wallet = { declines: false };
  await page.exposeFunction("signInTest", (xdr: string) => {
    if (wallet.declines) return { error: { code: -4, message: "The user rejected this request." } };
    const transaction = TransactionBuilder.fromXDR(xdr, network.passphrase);
    transaction.sign(key);
    return { signedTxXdr: transaction.toXDR() };
  });
  await page.addInitScript((address) => {
    const { signInTest } = window as unknown as { signInTest: (xdr: string) => Promise<never> };
    window.xBullSDK = {
      getAddress: async () => ({ address }),
      signTransaction: ({ xdr }) => signInTest(xdr),
    };
  }, key.publicKey());
  return wallet;
}

export const shortOf = (key: Keypair) => `${key.publicKey().slice(0, 4)}…${key.publicKey().slice(-4)}`;
