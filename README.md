<p align="center"><img src="web/public/icon.svg" width="128" alt="Attalu logo: a dark disc covering the sun"></p>

<h1 align="center">Attalu</h1>

<p align="center">
  <b>The market sees every future. It doesn't see you.</b><br>
  Private prediction markets on Stellar, with post-quantum zero-knowledge proofs.
</p>

<p align="center">
  <a href="#how-to-run"><b>Run it</b></a> ·
  <a href="#live-demo"><b>Live demo</b></a> ·
  <a href="docs/guide/start.md">User guide</a> ·
  <a href="docs/guide/developers.md">Technical docs</a> ·
  <a href="#roadmap">Roadmap</a>
</p>

On a public blockchain, every bet is tied to a wallet, and anyone can read your positions forever. Attalu is a
prediction market on Stellar where you can bet without that link: cover the sun, and a shared vault pays for your bet,
so the chain shows the bet but not your wallet. Try it at [**attalu.xyz**](https://attalu.xyz), on testnet with test
money. Built for Stellar Hacks: Full Orbit.

## Key features

- **Private bets.** A shared vault pays for your bet, so your wallet never appears next to it.
- **Post-quantum ZK proofs.** You prove you own money in the vault, not which deposit is yours. The proof uses hash
  functions only: no elliptic curves and no trusted setup.
- **Post-quantum signatures.** The hidden account that holds your private bet obeys an ML-DSA-44 key (FIPS 204), which
  the chain checks with a protocol 30 host function.
- **Proved in your browser, verified on chain.** Your browser makes the proof, and the vault contract checks it in one
  transaction.
- **A real order book.** Limit orders from 1¢ to 99¢, and you can sell before the result. A winning ticket pays $1.
- **No single judge.** Price markets settle on the mean of Reflector, RedStone and Chainlink. Other markets are answered
  with a bond that each challenge doubles, and after five answers two of three admins decide.
- **Anyone can open a market**, with written rules that never change. If the rules don't say YES, NO wins.

## Live demo

[attalu.xyz](https://attalu.xyz) runs on Stellar testnet with live markets, an order book and private betting. Here is
one private bet placed there, in three transactions:

1. **Deposit.** A wallet [deposits](https://stellar.expert/explorer/testnet/tx/1786d043931ba0d81c2e7bbfdab38e3b27db8b5454ecdccc0692175d146c81bf)
   $10 notes into the vault. This part is public.
2. **Prove.** The browser proves it owns one unspent note without saying which, and the vault
   [checks the proof and pays $10](https://stellar.expert/explorer/testnet/tx/ee701bb5724517ba9ee87e284d152fbcb9e1877b023222a8414f12b0b718dbbf)
   to a hidden account: a contract with a fresh ML-DSA-44 key for this market. Our relayer sent this transaction and
   paid its fee.
3. **Bet.** The hidden account [bets](https://stellar.expert/explorer/testnet/tx/a28bfb28e630273db3701ab3b5bdd15f9c9ff973882b021ce6974a6a253715c1),
   approved by a 2,420-byte ML-DSA-44 signature. It is sent from a small account made for this market, and the relayer
   pays its fee. The wallet from step 1 appears nowhere in it.

The proof is about 41 KB. Checking it on chain takes about 169M of the 400M CPU instructions a Stellar transaction may
use.

| Contract | Address |
|---|---|
| Market | [`CDCX4IXN7W5FJV7DPOC6D2PQ36RPXWBXFDB7T5SE72OTCTUDRMDSC7ME`](https://stellar.expert/explorer/testnet/contract/CDCX4IXN7W5FJV7DPOC6D2PQ36RPXWBXFDB7T5SE72OTCTUDRMDSC7ME) |
| Oracle | [`CDWU4PVMRQDKUVUO3NXZFVAK5TQJTV5W3GKS4HJ6E2FD6DJ5HN75RCQU`](https://stellar.expert/explorer/testnet/contract/CDWU4PVMRQDKUVUO3NXZFVAK5TQJTV5W3GKS4HJ6E2FD6DJ5HN75RCQU) |
| Vault | [`CCVV2A2GT7YD3OTJQ3I3342WN2MFEUG7JLZP7FX2CI5TKQPW3E2FEA23`](https://stellar.expert/explorer/testnet/contract/CCVV2A2GT7YD3OTJQ3I3342WN2MFEUG7JLZP7FX2CI5TKQPW3E2FEA23) |
| Account | [`CDQTOQWGFTUITBHBI4VSRKM3QZ27GFZLXMHJIITYTEPMISDYLWSLAW5P`](https://stellar.expert/explorer/testnet/contract/CDQTOQWGFTUITBHBI4VSRKM3QZ27GFZLXMHJIITYTEPMISDYLWSLAW5P) |

## How to run

### Prerequisites

- **Node 22.22** or newer
- **[Stellar CLI](https://developers.stellar.org/docs/tools/cli) 30**
- **Docker**
- **Rust**

There is nothing to configure: the scripts write the app's settings. Install once, at the root:

```bash
npm ci
```

### 1. Start a local network (optional)

Skip this step to use testnet.

```bash
scripts/local.sh network
```

### 2. Deploy the contracts

| Network | Command |
|---|---|
| **Local** | `scripts/local.sh deploy && scripts/local.sh seed` |
| **Testnet** | Skip this: our contracts are already deployed, with their addresses in `web/.env.testnet`. To deploy your own, run `rm web/.env.testnet && scripts/testnet.sh deploy && scripts/testnet.sh seed` |

On the local network, `seed` adds sample markets, trades and deposits, which takes about four minutes.

### 3. Start the relayer

Private bets need a relayer. It pays their network fees, so no wallet of yours is linked to them. Ours serves only
attalu.xyz, so run your own and keep it running. It makes its own key, gets test XLM and listens on port `8787`.

| Network | Command |
|---|---|
| **Local** | `scripts/local.sh relayer` |
| **Testnet** | `scripts/testnet.sh relayer` |

To run a relayer for other people, see [who pays the fees](docs/guide/developers.md#who-pays-the-fees).

### 4. Start the web app

In a second terminal, start the app and open http://localhost:5173:

| Network | Command |
|---|---|
| **Local** | `cd web && npm run dev` |
| **Testnet** | `cd web && npm run dev -- --mode testnet` |

Set Varial (formerly Freighter) to the same network:

| Setting | Local network | Testnet |
|---|---|---|
| Network | Add a custom network | Pick the test network |
| RPC URL | `http://127.0.0.1:8000/rpc` | — |
| Passphrase | `Standalone Network ; February 2017` | — |

Connect, press your address at the top, then **Get $1,000 of test dollars**. The sun at the top right switches between
public and private mode.

## Security and privacy limits

**Nothing is audited yet**, and nobody has independently checked that the proofs hide the bettor. Also:

- **A small crowd.** You hide among the depositors in the vault, and there are few on testnet today.
- **Public trade details.** A bet's size, price and time stay visible on chain, and they can help an observer link
  activity. [What else leaks](docs/privacy.md).
- **One relayer.** We run the only relayer for attalu.xyz. [It](docs/adr/0004-a-relayer-pays-for-hidden-accounts.md)
  pays for private bets with sponsored reserves and fee-bumps, and while it is down nobody can bet privately there. It
  can't touch your money, but it [sees your IP address and your hidden accounts](docs/privacy.md).
- **Results.** A wrong answer stands if nobody disputes it in time, and the three admin keys that decide after five
  answers are all ours today. [How markets are resolved](docs/guide/markets.md#who-resolves-a-market).
- **Not everything is post-quantum.** The proof and hidden accounts are. Your wallet, the fee accounts and Stellar itself
  still sign with Ed25519.
- **Our own activity.** We opened the first markets and placed the first orders ourselves.

[Technical limits](docs/guide/developers.md#limits) are in the docs.

## Roadmap

### Done

- [x] YES/NO markets with an order book, and selling before the result
- [x] Private bets through a shared vault
- [x] Post-quantum ZK proofs made in the browser and checked on chain in one transaction
- [x] Hidden accounts with ML-DSA-44 keys
- [x] A relayer that pays the fees of private bets
- [x] Markets anyone can open, with rules that never change
- [x] Price oracles, and bonded answers for every other market
- [x] Live on Stellar testnet

### Next

- [ ] **Multi-outcome markets**, with more than two answers to one question
- [ ] **An independent audit** of the contracts and the proof
- [ ] **Relayers run by others**, so private bets go on when ours is down
- [ ] **A larger crowd** in the vault
- [ ] **Mainnet**, after the audit
- [ ] **Post-quantum all the way**: wallets, fee accounts and Stellar move off Ed25519 as
  [Stellar's Quantum Preparedness Plan](https://stellar.org/blog/foundation-news/introducing-the-quantum-preparedness-plan)
  reaches accounts

[The full roadmap](docs/guide/roadmap.md) explains the order.

## Project structure

```text
.
├── contracts/     market with order book, oracle, vault, hidden account, proof verifier, test-dollar faucet
├── prover/        makes the proof, in Rust and WebAssembly
├── web/           the app; talks to a Stellar RPC node and to the relayer
├── relayer/       pays the network fees of private bets
├── relayer-api/   what the app and the relayer agree on: requests, answers, how a fee account is opened
├── scripts/       the local network and testnet: deploy, seed, relayer
└── docs/          user guide, technical docs and design decisions
```

More in the [prover docs](prover/README.md), the [developer guide](docs/guide/developers.md) and the
[user guide](docs/guide/start.md).

### Tests

```bash
# Contracts
cargo test

# Prover
cargo test --release --manifest-path prover/Cargo.toml

# Web app
cd web && npm run check && npm test

# Relayer
cd relayer && npm run check && npm test
```

## Credits and licence

The proof system follows the design and parameters of
[Logos Blockchain's circuits](https://github.com/logos-blockchain/research/pull/31) by thomaslavaur and David Rusu, which
build on [ePrint 2026/391](https://eprint.iacr.org/2026/391). The prover and verifier code is ours, with field arithmetic
and NTT from [Plonky3](https://github.com/Plonky3/Plonky3). Older commits contain Logos's prover, under the MIT licence.

Copyright 2026-2027 Ægir. [GPL-3.0-or-later](LICENSE).
