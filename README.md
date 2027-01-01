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

Built for Stellar Hacks: Full Orbit. It runs on testnet, with test money.

## How to run

Open **https://attalu.xyz**, or run it yourself. You need Node 22.22 or newer. There is nothing to configure.

```
cd web && npm ci && npm run dev -- --mode testnet
```

Then open either one, each in its own tab:

- **Demo**, http://localhost:5173/?demo: no wallet needed. The money, the markets and the vault's proofs are simulated.
- **Testnet**, http://localhost:5173: the real contracts and real proofs. Set Varial (formerly Freighter) to the test
  network, connect it, press your address at the top, then **Get $1,000 of test dollars**.

The sun at the top right switches between public and private mode.

## A private bet on testnet

Three transactions of one bet, placed on https://attalu.xyz:

1. A wallet [deposits](https://stellar.expert/explorer/testnet/tx/f84841c98e3c1b677c6574f9d068cff1c3486afbc00f1c7d6ff088fa84e21ac1)
   into the vault, in notes of $10. Everybody can see this.
2. The browser proves that it owns one unspent note. The vault
   [checks the proof and pays $10](https://stellar.expert/explorer/testnet/tx/3df92ac6c14a849fae714206e8c1e3e8b15b264bafcace72ef972c431fd37915)
   to a hidden account, a contract with a fresh key made for this market.
3. The hidden account [bets](https://stellar.expert/explorer/testnet/tx/1b2298d84f97c7ab6ce48719589c94c50ed357e3abb60bad66bbc934f367f148),
   approved by an ML-DSA-44 signature of 2,420 bytes. The wallet from step 1 appears nowhere in it.

Our relayer sent step 2. Step 3 came from a small account made for this market, and the relayer paid its fee.

The proof is about 41 KB. Checking it takes about 169M of the 400M CPU instructions that a transaction may use.

| Contract | Address |
|---|---|
| Market | [`CDFIH42MFNQTXR4XB7HJ2A7KIEH4J7AB4R2HKTSZEQH7G2VEXYFICQJZ`](https://stellar.expert/explorer/testnet/contract/CDFIH42MFNQTXR4XB7HJ2A7KIEH4J7AB4R2HKTSZEQH7G2VEXYFICQJZ) |
| Vault | [`CDSLRKORWQAONNBWKU476GCPGHXB45I4N6AT5YXPIWPUG7V7PAROZK3Z`](https://stellar.expert/explorer/testnet/contract/CDSLRKORWQAONNBWKU476GCPGHXB45I4N6AT5YXPIWPUG7V7PAROZK3Z) |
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
  there. An app you run yourself asks friendbot instead.
- **Wallets:** Varial was tried by hand on a local network only, xBull only against a stand-in, Albedo not at all.
- We opened the first markets and placed the first orders ourselves.

[Technical limits](docs/guide/developers.md#limits) are in the docs.

## Roadmap

Each milestone closes gaps listed above.

| Milestone | What it delivers | Status |
|---|---|---|
| **1. Testnet** | YES/NO markets with an order book. Private bets through a vault that checks a hash-only zero-knowledge proof on chain. Hidden accounts that sign with ML-DSA-44, and a relayer that pays their fees. The app at attalu.xyz. | Done, 1 January 2027 |
| **2. Multi-outcome markets** | One question with several answers, such as "Who wins the final?". Each answer is a YES/NO market in one group, and the written rules name exactly one winner: that answer resolves YES, every other NO. One screen shows the whole group, each answer with its price. | Next |
| **3. Results without one admin** | Three price oracles settle markets on a price, and bonded answers all others ([ADR 0006](docs/adr/0006-oracles-and-bonds-resolve.md)). Still to come: admins who are not us, more assets, and markets that settle without anybody pressing a button. | First version done, 1 January 2027 |
| **4. Ready for mainnet** | An independent audit of the contracts and the proof. Relayers run by others, so that private bets go on when ours is down. A larger crowd in the vault. Wallets tried by hand on mainnet. | Planned |
| **5. Post-quantum all the way** | Wallets, fee accounts and the relayer move to post-quantum signers as [Stellar's Quantum Preparedness Plan](https://stellar.org/blog/foundation-news/introducing-the-quantum-preparedness-plan) reaches accounts, in its second stage, planned for 2027. | Follows Stellar |

## Code

| Folder | |
|---|---|
| `contracts` | Market with order book, oracle, vault, hidden account, proof verifier, test-dollar faucet |
| [`prover`](prover/README.md) | Makes the proof, in Rust and WebAssembly |
| `web` | The app. It talks straight to a Stellar RPC node, and to the relayer in `web/src/relayer`, which runs on its own |
| [`docs`](docs/guide/developers.md) | How it works, the contract functions, and why it was built this way |

Tests:

```
cargo test                                                # contracts
cargo test --release --manifest-path prover/Cargo.toml    # prover
cd web && npm run check && npm test                       # app
```

To run everything on your own machine you also need Docker, Rust and Stellar CLI 30:

```
scripts/local.sh up && scripts/local.sh seed    # a local network with markets and trades, 3 minutes
cd web && npm run dev                           # set Varial to a custom network: http://127.0.0.1:8000

scripts/local.sh relayer                        # optional: pays for hidden accounts in place of friendbot
cd web && VITE_RELAYER_URL=http://127.0.0.1:8787 npm run dev
```

## Credits and licence

The proof system follows the design and parameters of
[Logos Blockchain's circuits](https://github.com/logos-blockchain/research/pull/31) by thomaslavaur and David Rusu, which
build on [ePrint 2026/391](https://eprint.iacr.org/2026/391). The prover and verifier code is ours, with field arithmetic
and NTT from [Plonky3](https://github.com/Plonky3/Plonky3). Older commits contain Logos's prover, under the MIT licence.

Copyright 2026-2027 Ægir. [GPL-3.0-or-later](LICENSE).
