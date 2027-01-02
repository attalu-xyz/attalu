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
  <a href="#done-and-not-yet">Done and not yet</a>
</p>

On a public chain, anyone can see which wallet placed which bet, forever. Attalu lets you bet without that: cover the
sun, and the same market takes your bet without showing your wallet. **Try it at https://attalu.xyz** (testnet, test
money). Built for Stellar Hacks: Full Orbit.

- **Private bets.** A shared vault pays for your bet, so your wallet never appears next to it.
- **Post-quantum ZK proofs.** You prove you own money in the vault, not which deposit is yours. Hash functions only: no
  elliptic curves, no trusted setup.
- **Post-quantum signatures.** Your private bet's hidden account obeys an ML-DSA-44 key (FIPS 204), checked on chain by a
  protocol 30 host function.
- **Verified on chain.** Your browser makes the proof; the vault contract checks it in one transaction.
- **A real order book.** Limit orders from 1¢ to 99¢, sell before the result. A winning ticket pays $1.
- **No single judge.** Price markets settle on the mean of Reflector, RedStone and Chainlink. Others are answered with a
  bond that any challenger doubles; after five answers, two of three admins decide.
- **Anyone can open a market**, with written rules that never change. If the rules don't say YES, NO wins.

## How to run

### Prerequisites

- **Node 22.22** or newer
- **[Stellar CLI](https://developers.stellar.org/docs/tools/cli) 30**
- **Docker**
- **Rust**

**Nothing to configure** — the scripts write the app's settings. Install once, at the root:

```
npm ci
```

### 1. Start a local network (optional)

Skip this to use testnet.

```
scripts/local.sh network
```

### 2. Deploy the contracts

| Network | Command |
|---|---|
| **Local** | `scripts/local.sh deploy && scripts/local.sh seed` (adds markets, trades and deposits; about 4 minutes) |
| **Testnet** | Skip: ours are deployed, addresses in `web/.env.testnet`. Your own: `rm web/.env.testnet && scripts/testnet.sh deploy && scripts/testnet.sh seed` |

### 3. Start the relayer

**Private bets need a relayer** — it pays their network fees, so no wallet of yours is linked to them. Ours serves only
attalu.xyz, so run your own and keep it running: it makes its own key, gets test XLM and listens on port 8787. To host
one for others, see [who pays the fees](docs/guide/developers.md#who-pays-the-fees).

| Network | Command |
|---|---|
| **Local** | `scripts/local.sh relayer` |
| **Testnet** | `scripts/testnet.sh relayer` |

### 4. Start the web app

In a second terminal, start the app and open http://localhost:5173. Set Varial (formerly Freighter) to the same network:

| | Local network | Testnet |
|---|---|---|
| **Start the app** | `cd web && npm run dev` | `cd web && npm run dev -- --mode testnet` |
| **Network in Varial** | Add a custom one | Pick the test network |
| **RPC URL** | `http://127.0.0.1:8000/rpc` | — |
| **Passphrase** | `Standalone Network ; February 2017` | — |

Connect, press your address at the top, then **Get $1,000 of test dollars**. The sun at the top right switches between
public and private mode.

## A private bet on testnet

One bet on https://attalu.xyz, in **three transactions**:

1. A wallet [deposits](https://stellar.expert/explorer/testnet/tx/1786d043931ba0d81c2e7bbfdab38e3b27db8b5454ecdccc0692175d146c81bf)
   $10 notes into the vault — this part is public.
2. The browser proves it owns one unspent note, and the vault
   [checks the proof and pays $10](https://stellar.expert/explorer/testnet/tx/ee701bb5724517ba9ee87e284d152fbcb9e1877b023222a8414f12b0b718dbbf)
   to a hidden account: a contract with a fresh key for this market. Our relayer sent it.
3. The hidden account [bets](https://stellar.expert/explorer/testnet/tx/a28bfb28e630273db3701ab3b5bdd15f9c9ff973882b021ce6974a6a253715c1),
   approved by a 2,420-byte ML-DSA-44 signature and sent from a small account made for this market, with the fee paid by
   the relayer. **The wallet from step 1 appears nowhere.**

The proof is **about 41 KB**; checking it takes **about 169M** of a transaction's 400M CPU instructions.

| Contract | Address |
|---|---|
| Market | [`CDCX4IXN7W5FJV7DPOC6D2PQ36RPXWBXFDB7T5SE72OTCTUDRMDSC7ME`](https://stellar.expert/explorer/testnet/contract/CDCX4IXN7W5FJV7DPOC6D2PQ36RPXWBXFDB7T5SE72OTCTUDRMDSC7ME) |
| Oracle | [`CDWU4PVMRQDKUVUO3NXZFVAK5TQJTV5W3GKS4HJ6E2FD6DJ5HN75RCQU`](https://stellar.expert/explorer/testnet/contract/CDWU4PVMRQDKUVUO3NXZFVAK5TQJTV5W3GKS4HJ6E2FD6DJ5HN75RCQU) |
| Vault | [`CCVV2A2GT7YD3OTJQ3I3342WN2MFEUG7JLZP7FX2CI5TKQPW3E2FEA23`](https://stellar.expert/explorer/testnet/contract/CCVV2A2GT7YD3OTJQ3I3342WN2MFEUG7JLZP7FX2CI5TKQPW3E2FEA23) |
| Account | [`CDQTOQWGFTUITBHBI4VSRKM3QZ27GFZLXMHJIITYTEPMISDYLWSLAW5P`](https://stellar.expert/explorer/testnet/contract/CDQTOQWGFTUITBHBI4VSRKM3QZ27GFZLXMHJIITYTEPMISDYLWSLAW5P) |

## Done and not yet

- [x] **YES/NO markets** with an order book, and selling before the result
- [x] **Private bets** through a shared vault
- [x] **A post-quantum ZK proof**, made in the browser and checked on chain in one transaction
- [x] **Post-quantum hidden accounts**, with ML-DSA-44 keys
- [x] **A relayer** that pays the fees of private bets
- [x] **Markets anyone can open**, with rules that never change
- [x] **Results without a single admin** — but a wrong answer stands if nobody disputes it in time, and the three admin
  keys that decide after five answers are all ours today. [How markets are resolved](docs/guide/markets.md#who-resolves-a-market).
- [x] **Live on testnet** at https://attalu.xyz. We opened the first markets and placed the first orders ourselves.
- [ ] **Multi-outcome markets** — next.
- [ ] **An independent audit** — nothing is audited yet, and nobody has independently checked that the proofs hide the
  bettor.
- [ ] **Relayers run by others** — today we host the only one, for https://attalu.xyz.
  [It](docs/adr/0004-a-relayer-pays-for-hidden-accounts.md) pays for private bets with sponsored reserves and fee-bumps.
  It can't touch your money, but it [sees your IP address and hidden accounts](docs/privacy.md), and while it is down
  nobody can bet privately there.
- [ ] **A larger crowd** — privacy depends on it: you hide among the depositors, and there are few today. A bet's size,
  price and time stay public. [What else leaks](docs/privacy.md).
- [ ] **Mainnet** — after the audit.
- [ ] **Post-quantum all the way** — the proof and hidden accounts already are; your wallet, the fee accounts and
  Stellar itself still sign with Ed25519 and move as
  [Stellar's Quantum Preparedness Plan](https://stellar.org/blog/foundation-news/introducing-the-quantum-preparedness-plan)
  reaches accounts.

[The roadmap](docs/guide/roadmap.md) · [Technical limits](docs/guide/developers.md#limits)

## Code

```
.
├── contracts/     market with order book, oracle, vault, hidden account, proof verifier, test-dollar faucet
├── prover/        makes the proof, in Rust and WebAssembly
├── web/           the app; talks straight to a Stellar RPC node and to the relayer
├── relayer/       small server that pays the network fees of private bets
├── relayer-api/   what the app and the relayer agree on: requests, answers, how a fee account is opened
├── scripts/       the local network and testnet: deploy, seed, relayer
└── docs/          how it works, the contract functions, and why it is built this way
```

More in [prover/README.md](prover/README.md) and [docs/guide/developers.md](docs/guide/developers.md).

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
