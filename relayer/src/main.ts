/** `relayer.ts` over HTTP. Put it behind TLS, and keep that from logging addresses too. */
import { createServer } from "node:http";
import { Keypair } from "@stellar/stellar-sdk";
import { relayer } from "./relayer.ts";

function setting(name: string, otherwise?: string): string {
  const value = process.env[name] || otherwise;
  if (!value) throw new Error(`set ${name}`);
  return value;
}

const key = Keypair.fromSecret(setting("RELAYER_SECRET"));
const answer = relayer({
  key,
  rpcUrl: setting("VITE_RPC_URL"),
  passphrase: setting("VITE_NETWORK_PASSPHRASE"),
  vaultId: setting("VITE_VAULT_ID"),
  marketId: setting("VITE_MARKET_ID"),
  accountsId: setting("VITE_ACCOUNTS_ID"),
  daily: BigInt(setting("RELAYER_DAILY_XLM", "100")) * 10_000_000n,
});
/** The one site whose pages may ask, such as https://attalu.xyz. Unset, any may. Only browsers say where they come from. */
const site = process.env.RELAYER_ORIGIN;
/** A proof is about 41 KB, and hex doubles it. */
const LONGEST = 200_000;

const port = Number(setting("PORT", "8787"));
createServer(async (request, response) => {
  response.setHeader("access-control-allow-origin", site ?? "*");
  response.setHeader("content-type", "application/json");
  // The header above only hides the answer from other sites: their requests would still be paid for.
  const { origin } = request.headers;
  if (site && origin && origin !== site) return void response.writeHead(403).end('{"refusal":"bad-input"}');
  let body = "";
  try {
    for await (const chunk of request.setEncoding("utf8")) {
      body += chunk;
      if (body.length > LONGEST) return void response.writeHead(413).end('{"refusal":"bad-input"}');
    }
  } catch {
    return; // hung up
  }
  response.end(JSON.stringify(await answer(request.url ?? "/", body)));
}).listen(port, setting("HOST", "127.0.0.1"), () => {
  console.log(`relayer ${key.publicKey()} on port ${port}`);
});
