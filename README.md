<p align="center"><img src="web/public/icon.svg" width="128" alt="Attalu's logo: a dark disc covering the sun"></p>

<h1 align="center">Attalu</h1>

<p align="center">
  <b>The prediction market that doesn't see you.</b><br>
  Private bets on Stellar, paid with post-quantum zero-knowledge proofs.
</p>

<p align="center">
  <a href="#how-to-run"><b>Run it</b></a> ·
  <a href="#a-private-bet-on-testnet">See it on testnet</a> ·
  <a href="docs/guide/start.md">User guide</a> ·
  <a href="docs/guide/developers.md">How it works</a> ·
  <a href="#what-is-not-finished">What is not finished</a> ·
  <a href="#roadmap">Roadmap</a>
</p>

On a public chain, anybody can read which wallet placed which bet, for good. Attalu is for people who would rather not
publish what they bet on politics, their own industry or their employer. Cover the sun, and the same market takes your bet
without showing your wallet.

- **Private bets.** A shared vault pays for your bet, so the chain never shows your wallet next to it.
- **Post-quantum ZK proofs.** You prove that you own money in the vault, not which deposit is yours. The proof rests on
  hash functions only: no elliptic curves for a quantum computer to break, and no trusted setup.
- **Post-quantum signatures.** The hidden account that holds your private bet obeys an ML-DSA-44 key (FIPS 204), which
  the chain checks with a host function of protocol 30.
- **Verified on chain.** Your browser makes the proof, and the vault contract checks it in one Stellar transaction.
- **A real order book.** Limit orders from 1¢ to 99¢, and you can sell before the result. A winning ticket pays $1.
- **No single judge.** The mean of Reflector, RedStone and Chainlink settles markets on a price. In all others people
  answer with a bond, whoever disagrees doubles it, and after five answers two of three admins decide.
- **Anyone can open a market**, with written rules that never change. If the rules do not say YES, NO wins.

Built for Stellar Hacks: Full Orbit. **Try it at https://attalu.xyz**, where everything works, on testnet with test money.

## How to run

These four steps run the whole stack yourself, from the network to the web app.

### Prerequisites

| Tool | Needed for |
|---|---|
| **Node 22.22** or newer | Steps 3 and 4 |
| **[Stellar CLI](https://developers.stellar.org/docs/tools/cli) 30** | Steps 1 to 3 |
| **Docker** | Step 1 |
| **Rust** | Step 2 |

There is nothing to configure: the scripts write the app's settings. Install once, at the root:

```
npm ci
```

### 1. Start a local network (optional)

A Stellar network in Docker, on your machine only. Skip this step to use testnet.

```
scripts/local.sh network
```

### 2. Deploy the contracts

On the local network, deploy them and add markets, trades and deposits to try, in about 4 minutes:

```
scripts/local.sh deploy && scripts/local.sh seed
```

On testnet our contracts are already there, with their addresses in `web/.env.testnet`, so you can skip this step. To
deploy your own instead:

```
rm web/.env.testnet && scripts/testnet.sh deploy && scripts/testnet.sh seed
```

### 3. Start the relayer

**Private bets need a relayer**, which pays their network fees so that no wallet of yours is linked to them. Ours serves
only attalu.xyz. Start your own and keep it running: it makes its own key, gets test XLM and listens on port 8787.

```
scripts/local.sh relayer      # local network
scripts/testnet.sh relayer    # testnet
```

[Hosting one for others](docs/guide/developers.md#who-pays-the-fees) is in the docs.

### 4. Start the web app

In a second terminal:

```
cd web && npm run dev                      # local network
cd web && npm run dev -- --mode testnet    # testnet
```

Open the address it prints, http://localhost:5173 unless that port is taken. In Varial (formerly Freighter), pick the
test network, or for the local network add a custom one with the RPC URL `http://127.0.0.1:8000/rpc` and the passphrase
`Standalone Network ; February 2017`. Connect, press your address at the top, then **Get $1,000 of test dollars**. The
sun at the top right switches between public and private mode.

## A private bet on testnet

Three transactions of one bet, placed on https://attalu.xyz:

1. A wallet [deposits](https://stellar.expert/explorer/testnet/tx/1786d043931ba0d81c2e7bbfdab38e3b27db8b5454ecdccc0692175d146c81bf)
   into the vault, in notes of $10. Everybody can see this.
2. The browser proves that it owns one unspent note. The vault
   [checks the proof and pays $10](https://stellar.expert/explorer/testnet/tx/ee701bb5724517ba9ee87e284d152fbcb9e1877b023222a8414f12b0b718dbbf)
   to a hidden account, a contract with a fresh key made for this market.
3. The hidden account [bets](https://stellar.expert/explorer/testnet/tx/a28bfb28e630273db3701ab3b5bdd15f9c9ff973882b021ce6974a6a253715c1),
   approved by an ML-DSA-44 signature of 2,420 bytes. The wallet from step 1 appears nowhere in it.

Our relayer sent step 2. Step 3 came from a small account made for this market, and the relayer paid its fee.

The proof is about 41 KB. Checking it takes about 169M of the 400M CPU instructions that a transaction may use.

| Contract | Address |
|---|---|
| Market | [`CDCX4IXN7W5FJV7DPOC6D2PQ36RPXWBXFDB7T5SE72OTCTUDRMDSC7ME`](https://stellar.expert/explorer/testnet/contract/CDCX4IXN7W5FJV7DPOC6D2PQ36RPXWBXFDB7T5SE72OTCTUDRMDSC7ME) |
| Oracle | [`CDWU4PVMRQDKUVUO3NXZFVAK5TQJTV5W3GKS4HJ6E2FD6DJ5HN75RCQU`](https://stellar.expert/explorer/testnet/contract/CDWU4PVMRQDKUVUO3NXZFVAK5TQJTV5W3GKS4HJ6E2FD6DJ5HN75RCQU) |
| Vault | [`CCVV2A2GT7YD3OTJQ3I3342WN2MFEUG7JLZP7FX2CI5TKQPW3E2FEA23`](https://stellar.expert/explorer/testnet/contract/CCVV2A2GT7YD3OTJQ3I3342WN2MFEUG7JLZP7FX2CI5TKQPW3E2FEA23) |
| Account | [`CDQTOQWGFTUITBHBI4VSRKM3QZ27GFZLXMHJIITYTEPMISDYLWSLAW5P`](https://stellar.expert/explorer/testnet/contract/CDQTOQWGFTUITBHBI4VSRKM3QZ27GFZLXMHJIITYTEPMISDYLWSLAW5P) |

## What is not finished

- **Nothing is audited**, and nobody has independently reviewed that the proofs hide the bettor.
- **Not everything is post-quantum.** The proof and the hidden accounts are. Your wallet, the accounts that pay the
  fees and Stellar itself still sign with Ed25519.
- **A wrong answer stands if nobody disputes it in time**, and after five answers you trust two of three admins, whose
  keys are all ours today. [How markets are resolved](docs/guide/markets.md#who-resolves-a-market).
- **Privacy depends on the crowd.** You hide among the depositors, and there are few today. The size, price and time of a
  bet stay public. [What else leaks](docs/privacy.md).
- **We host the only relayer**, for https://attalu.xyz. [It](docs/adr/0004-a-relayer-pays-for-hidden-accounts.md) pays
  the network for private bets, with Stellar's sponsored reserves and fee-bumps. It cannot touch your money, but it
  [sees your IP address and your hidden accounts](docs/privacy.md), and while it is down nobody can place a private bet
  there. Your own copy of the app needs [your own](#how-to-run).
- We opened the first markets and placed the first orders ourselves.

[Technical limits](docs/guide/developers.md#limits) are in the docs.

## Roadmap

Testnet is done, and no single admin sets the results any more. Next come multi-outcome markets, then mainnet once an
independent audit is done, and post-quantum signers for the rest as Stellar's own plan reaches accounts.
[The roadmap](docs/guide/roadmap.md) has the milestones and why they come in this order.

## Code

| Folder | |
|---|---|
| `contracts` | Market with order book, oracle, vault, hidden account, proof verifier, test-dollar faucet |
| [`prover`](prover/README.md) | Makes the proof, in Rust and WebAssembly |
| `web` | The app. It talks straight to a Stellar RPC node, and to the relayer |
| `relayer` | A small server that pays the network fees of private bets |
| `relayer-api` | What the app and the relayer have to agree on: the requests, the answers and how a fee account is opened |
| [`docs`](docs/guide/developers.md) | How it works, the contract functions, and why it was built this way |

Tests:

```
cargo test                                                # contracts
cargo test --release --manifest-path prover/Cargo.toml    # prover
cd web && npm run check && npm test                       # app
cd relayer && npm run check && npm test                   # relayer
```

## Credits and licence

The proof system follows the design and parameters of
[Logos Blockchain's circuits](https://github.com/logos-blockchain/research/pull/31) by thomaslavaur and David Rusu, which
build on [ePrint 2026/391](https://eprint.iacr.org/2026/391). The prover and verifier code is ours, with field arithmetic
and NTT from [Plonky3](https://github.com/Plonky3/Plonky3). Older commits contain Logos's prover, under the MIT licence.

Copyright 2026-2027 Ægir. [GPL-3.0-or-later](LICENSE).
