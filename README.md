# Attalu

A yes-or-no prediction market on Stellar where you can bet without showing your wallet.

Anyone can open a question with written rules. People trade YES and NO tickets in an order book, and a winning ticket
pays $1. Normally the chain shows which wallet placed each bet. In private mode a shared vault pays for the bet instead,
and a zero-knowledge proof shows that you have money in the vault without saying which deposit is yours.

**Who it is for:** people who want to bet on politics, sport or their own industry without tying each bet to their
wallet.

Built for Stellar Hacks: Full Orbit.

## How to run

You need Node 22.22 or newer. There is nothing to configure.

```
cd web && npm ci && npm run dev -- --mode testnet
```

Then open either one, each in its own tab:

- **Demo**, http://localhost:5173/?demo: no wallet needed. The money, the markets and the vault's proofs are simulated.
- **Testnet**, http://localhost:5173: the real contracts and real proofs. Set Varial (formerly Freighter) to the test
  network, connect it, press your address at the top, then **Get $1,000 of test dollars**.

The sun at the top right switches between public and private mode.

## On testnet

| Contract | Address |
|---|---|
| Market | [`CDFIH42MFNQTXR4XB7HJ2A7KIEH4J7AB4R2HKTSZEQH7G2VEXYFICQJZ`](https://stellar.expert/explorer/testnet/contract/CDFIH42MFNQTXR4XB7HJ2A7KIEH4J7AB4R2HKTSZEQH7G2VEXYFICQJZ) |
| Vault | [`CDSLRKORWQAONNBWKU476GCPGHXB45I4N6AT5YXPIWPUG7V7PAROZK3Z`](https://stellar.expert/explorer/testnet/contract/CDSLRKORWQAONNBWKU476GCPGHXB45I4N6AT5YXPIWPUG7V7PAROZK3Z) |

One private bet, from our end-to-end test:

1. A wallet [deposits](https://stellar.expert/explorer/testnet/tx/f8afa7f323fb7bce2888fe85d547582d1f46134ac3744630b42da315d59e4b22)
   into the vault, in notes of $10. Everybody can see this.
2. The browser proves that it owns one unspent note. The vault
   [checks the proof and pays $10](https://stellar.expert/explorer/testnet/tx/818ff0252885499a6e640b496aeb3d764c5eea4d37c8126dde002cb01dfcf15a)
   to a hidden account, a fresh key made for this market.
3. The hidden account [bets](https://stellar.expert/explorer/testnet/tx/c8f08bc13ff137c5836b400b0b0d6a6d40078215eee83b8f3823bbaa83c6e4ab).
   The wallet from step 1 appears nowhere in it.

The proof uses only hash functions and needs no trusted setup. It is about 41 KB, and the vault checks it in one
transaction, for about 169M of the 400M CPU instructions allowed.

## What is not finished

- **Nothing is audited**, and nobody has independently reviewed that the proofs hide the bettor.
- **An admin sets every result.** You have to trust that person. There is no appeal.
- **Privacy depends on the crowd.** You hide among the depositors, and there are few today. The size, price and time of a
  bet stay public. [What else leaks](docs/privacy.md).
- **Private bets need a fee source on mainnet.** On testnet, friendbot pays the hidden accounts' fees.
- **Wallets:** Varial was tried by hand on a local network only, xBull only against a stand-in, Albedo not at all.
- We opened the first markets and placed the first orders ourselves.

[Technical limits](docs/guide/developers.md#limits) are in the docs.

## Code

| Folder | |
|---|---|
| `contracts` | Market with order book, vault, proof verifier, test-dollar faucet |
| [`prover`](prover/README.md) | Makes the proof, in Rust and WebAssembly |
| `web` | The app. It talks straight to a Stellar RPC node; there is no backend |
| [`docs`](docs/guide/developers.md) | How it works, the contract functions, and why it was built this way |

Tests:

```
cargo test                                                # contracts
cargo test --release --manifest-path prover/Cargo.toml    # prover
cd web && npm run check && npm test                       # app
```

To run everything on your own machine you also need Docker, Rust and Stellar CLI 30:

```
scripts/local.sh up && scripts/local.sh seed    # a local network with contracts, markets and trades
cd web && npm run dev                           # connect as "Test person", no wallet needed
```

## Credits and licence

The proof system follows the design and parameters of
[Logos Blockchain's circuits](https://github.com/logos-blockchain/research/pull/31) by thomaslavaur and David Rusu, which
build on [ePrint 2026/391](https://eprint.iacr.org/2026/391). The prover and verifier code is ours, with field arithmetic
and NTT from [Plonky3](https://github.com/Plonky3/Plonky3). Older commits contain Logos's prover, under the MIT licence.

Copyright 2026-2027 Ægir. [GPL-3.0-or-later](LICENSE).
