# Attalu

**The market sees every future. It doesn't see you.**

A yes-or-no prediction market on Stellar. Anyone can open a question with written rules, and a winning ticket
pays $1. Bet from your own wallet, or switch to private: the page goes dark, and your bet is paid out of a
shared vault, so the chain shows the bet but not whose it is.

> Test money only. Nothing here has been audited, and an admin sets every result for now.

## How a private bet works

1. **Deposit** $10 notes into the vault from your wallet. Everybody can see that you did.
2. **Prove**, in your browser, that you own one unspent note, without saying which one.
3. **The vault pays** $10 to a hidden account, a fresh key made for this one market.
4. **Bet** with the hidden account. Later, withdraw to any address that can hold the dollar.

The proof uses only hash functions and needs no trusted setup. It is about 41 KB, takes a few seconds or less to
make in the browser, and costs about 161M of the 400M CPU instructions a Stellar transaction may use to check.

It hides who paid, not the bet's size, price or time, and it hides you only among the other depositors.
[What leaks](docs/privacy.md) lists the rest, including what the RPC node can learn.

## Try it

The demo needs no wallet and no network; its money and markets are made up:

```
cd web && npm ci && npm run dev      # then open the address it prints with /?demo at the end
```

The real contracts, on a Stellar network inside Docker on your own machine (needs Docker, Rust and Stellar CLI 30):

```
scripts/local.sh up                  # start the network, deploy
scripts/local.sh seed                # people, markets, trades, deposits: 2 to 3 minutes
cd web && npm run dev                # connect as "Test person", no wallet extension needed
scripts/local.sh down                # remove it all
```

To use a wallet of your own there, add the network to it with the addresses in `web/.env.local`, connect, and press
"Get $1,000 of test dollars".

The same contracts are on Stellar's public test network since 1 January 2027, at the addresses in
[web/.env.testnet](web/.env.testnet). Set your wallet to the test network first:

```
cd web && npm run dev -- --mode testnet
```

We opened its first four markets and placed the first orders ourselves, to have something to try. The deposits are
real ones only, so the crowd to hide in is small. `scripts/testnet.sh` made that deployment and can make another.

## Wallets

| Wallet | Tried with this app |
|---|---|
| Varial, called Freighter until October 2026 | Extension 5.54.0, on the local network: connect, test dollars, a bet |
| xBull | Only against a stand-in for its extension |
| Albedo, on the test network and mainnet only | Not yet |

The wallet signs what you do in public. Hidden accounts sign inside the app, and your wallet never hears of them.

## What is where

| Folder | What it does |
|---|---|
| `contracts/market` | Markets, order book, payouts |
| `contracts/vault` | Takes $10 notes, pays hidden accounts |
| `contracts/verifier` | Checks the proof; a library compiled into the vault |
| `contracts/faucet` | Hands out test dollars |
| `prover` | Makes the proof that `verifier` checks, natively or as WebAssembly |
| `web` | The app. It talks to a Stellar RPC node and, if set up with one, to our relayer in `web/src/relayer`, which pays the fees of hidden accounts |
| `scripts` | The local network, and the deployment on the test network |
| `sim` | Attack simulation of a parked design, settling disputes by staking |

The docs for users are in [docs/guide](docs/guide/start.md), and the app shows them at `/docs`. A change in behaviour
updates them in the same commit.

Words we use: [GLOSSARY.md](GLOSSARY.md). Why things are the way they are: [docs/adr](docs/adr).

## The relayer

```
scripts/local.sh relayer                                  # or scripts/testnet.sh relayer; listens on port 8787
cd web && VITE_RELAYER_URL=http://127.0.0.1:8787 npm run dev
```

It pays at most `RELAYER_DAILY_XLM` a day, 100 if unset. Put no more XLM into its key than you can lose, and keep the key:
it pays only for the accounts it opened itself.

## Test

```
stellar contract build --package market --optimize=false
stellar contract build --package vault --optimize=false
cargo test                                                # contracts; the first run compiles for minutes
cargo test -- --ignored --nocapture                       # what they cost on the network
cargo test --release --manifest-path prover/Cargo.toml
cd web && npm run check && npm test && npm run e2e        # the app, on demo data
scripts/local.sh test                                     # the app's network code, on the local network
```

`web/e2e/private-bet.spec.ts` plays a whole private bet on the local network, from deposit to payout, and
`web/e2e/relayer.spec.ts` a private bet paid by a running relayer, if `VITE_RELAYER_URL` names one,
`web/e2e/wallet.spec.ts` the first minutes of somebody with an empty wallet. With `NETWORK=testnet` they and the app play on
the test network; both passed there on 1 January 2027.

## Known limits

- **The admin is trusted.** A wrong result cannot be undone, and a lost admin key freezes unsettled markets.
- **Fees of hidden accounts** are paid by friendbot, or by a [relayer](docs/adr/0004-a-relayer-pays-for-hidden-accounts.md)
  where there is none. Whoever runs the relayer pays out of their own pocket, 1 XLM of reserve for each account on top.
  It sees the IP address of the person asking, serves one note at a time, and nobody hosts one yet.
- **Order book spam.** One order meets at most ten others and gives the rest back. Tiny orders in front of a large
  one use up those ten, so whoever wants more gets part and places again, paying a fee each time, while the tiny
  orders trade. A price also holds at most 50 orders of one kind, so small orders can fill it and turn others away
  there, at the price of the money those orders hold.
- **The portfolio slows down with every market.** It asks the node twice per market: 1.8 seconds with 81 markets on
  a local node, and more on a distant one.
- **A small crowd hides little.** With few deposits, guessing who paid is easy.
- **A copied leaf stops a deposit.** Whoever sees a deposit on its way can deposit one of its leaves first, for $10
  that its owner can then spend, and the whole batch fails with `LeafUsed`.
- **Shared numbers.** Orders and deposits take the next number of a counter everybody shares, and a transaction has
  to name beforehand the entries it writes. When two people act in the same moment, one of them can fail and has to
  try again. The app names the next few order numbers in advance, so this is left to deposits.

## Credits and licence

The design and the parameters of the proof system come from the post-quantum circuits of
[Logos Blockchain](https://github.com/logos-blockchain/research/pull/31) (thomaslavaur and David Rusu), which build on
[ePrint 2026/391](https://eprint.iacr.org/2026/391). The code of the prover is ours: it was written from our verifier
alone, without sight of theirs, and takes its field arithmetic and NTT from
[Plonky3](https://github.com/Plonky3/Plonky3) (MIT or Apache-2.0). Older commits contain Logos's prover, under the MIT
licence. Nobody has reviewed independently that our proofs hide who made them.

Copyright 2026-2027 Ægir, under the [GNU General Public License](LICENSE), version 3 or any later one: whoever passes on a changed copy has to publish its source under the same licence.
