# How it works

There is no backend: the web app talks to a Stellar RPC node, and for the fees of hidden accounts to [whoever pays them](#who-pays-the-fees). Prices, books and accounts come from contract views, trades from contract events, so the trade history reaches back only as far as the node keeps events, about a week.

## Contracts

Each function also takes the Soroban environment, left out here. Money is in units of one ten-millionth of a dollar, prices in whole cents, and `Side` is `Yes` or `No`. No contract has an upgrade function.

### Market

Holds the markets, one order book each, and the balances.

| Function | Who may call | What it does |
|---|---|---|
| `__constructor(token: Address, admin: Address)` | Runs once, at deployment | Fixes the dollar token and the admin, which is the oracle contract. |
| `open(creator: Address, question: String, rules: String, source: String, opens: u64) -> u32` | Anyone, signing as `creator` | Opens a market that closes at `opens` and returns its number. |
| `bid(who: Address, id: u32, side: Side, price: u32, qty: i128, by_ticket: bool) -> Placed` | `who` | Matches the order against at most 10 waiting ones. Returns `Placed { order: u32, unfilled: i128 }`: the number of what waits in the book, or 0, and how many tickets it gave back because more orders would have matched; their cash goes to the balance, tickets to `who`. `by_ticket` pays with tickets of the other side, which is how selling works. |
| `cancel(order: u32)` | The owner; anyone once the market is resolved | Removes a waiting order and gives its owner what it held. |
| `merge(who: Address, id: u32, qty: i128)` | `who` | Turns pairs back into dollars in the balance. |
| `resolve(id: u32, result: Side)` | The oracle contract, once, from the closing time on | Sets the result. |
| `claim(who: Address, id: u32) -> i128` | Anyone, for anyone | Pays $1 per winning ticket of `who` into their balance. |
| `deposit(from: Address, to: Address, amount: i128)` | `from` | Adds to the balance of `to` from the wallet of `from`. `to` may not be the market itself. |
| `withdraw(who: Address, to: Address) -> i128` | `who` | Sends the whole balance of `who` to `to`, which may not be the market itself. |
| `admin() -> Address` | Anyone (read) | The oracle contract. |
| `get_market(id: u32) -> Market` | Anyone (read) | One market. |
| `get_rules(id: u32) -> String` | Anyone (read) | Its rules. They never change. |
| `count() -> u32` | Anyone (read) | How many markets there are. |
| `get_order(order: u32) -> Option<Order>` | Anyone (read) | One waiting order. |
| `book(id: u32) -> (Vec<Row>, Vec<Row>)` | Anyone (read) | Bids for YES and for NO, best first. |
| `orders(who: Address, id: u32) -> Vec<(u32, Order)>` | Anyone (read) | Waiting orders of `who` in a market. |
| `holdings(who: Address, id: u32) -> (Pair, i128)` | Anyone (read) | Tickets of `who` in a market, and their balance. |

It publishes the events `Opened`, `Traded` and `Resolved`.

### Oracle

Decides how markets end. It holds the bonds until then.

| Function | Who may call | What it does |
|---|---|---|
| `__constructor(config: Config)` | Runs once, at deployment | Fixes the token, the market, three admins, how long an answer has to stand, the three price oracles and the assets they know. |
| `open(creator: Address, question: String, rules: String, source: String, opens: u64, asset: Symbol, price: i128) -> u32` | Anyone, signing as `creator` | Opens a price market: YES wins if `asset` costs `price` or more at `opens`. Other markets are opened at the market contract. |
| `settle(id: u32) -> Side` | Anyone | Sets the result: from the price oracles, or from an answer that has stood long enough. |
| `answer(who: Address, id: u32, side: Side)` | `who` | Answers a closed market, or disagrees with its last answer, and takes the bond from the wallet of `who`. |
| `vote(admin: Address, id: u32, side: Side)` | One of the admins, after five answers | The second vote for a side sets the result. |
| `get(id: u32) -> (Option<Target>, Option<Claim>, i128, u64)` | Anyone (read) | The condition of a price market, the answer so far, the next bond, and from when on people may answer. |
| `config() -> Config` | Anyone (read) | What was fixed at deployment. |

From RedStone it reads the last 10 prices, from Chainlink at most the last 30 rounds, from Reflector its 5-minute price. Each of the three can be changed by whoever runs it, and this contract cannot switch to another one.

### Vault

Sells $10 notes and pays for a note once, on proof.

| Function | Who may call | What it does |
|---|---|---|
| `__constructor(token: Address, market: Address)` | Runs once, at deployment | Fixes the dollar token and the market contract. |
| `deposit(from: Address, leaves: Vec<BytesN<36>>) -> u32` | `from` | Buys one note per leaf and returns the number of the first. |
| `spend(to: Address, publics: BytesN<116>, proof: Bytes)` | Anyone; the proof works only for `to` | Checks the proof and moves $10 into the market balance of `to`. |
| `count() -> u32` | Anyone (read) | How many notes were ever deposited. |
| `leaves(from: u32, limit: u32) -> Vec<BytesN<36>>` | Anyone (read) | Up to 100 leaves, to rebuild the tree. |
| `root() -> BytesN<36>` | Anyone (read) | The current root of the tree. |
| `spent(nullifier: BytesN<36>) -> bool` | Anyone (read) | Whether a note is spent. |
| `context(to: Address) -> BytesN<36>` | Anyone (read) | The value a proof for `to` must carry. |

The proof checker in `contracts/verifier` is a library compiled into the vault, not a contract of its own.

### Account

A hidden account, and the contract that opens them: the one deployed first has no key and can approve nothing.

| Function | Who may call | What it does |
|---|---|---|
| `__constructor(key: Option<BytesN<1312>>)` | Runs once, at deployment | Fixes the ML-DSA-44 public key. |
| `open(key: BytesN<1312>) -> Address` | Anyone | Puts the account of `key` on chain, if it is not there yet. Its address is a hash of the key. |
| `is_open(key: BytesN<1312>) -> bool` | Anyone (read) | Whether it is there. |
| `__check_auth(payload, signature: BytesN<2420>, calls)` | Stellar, when a call needs the account | Accepts the call if the key signed it. |

### Faucet

Test networks only. `__constructor(token: Address)` runs at deployment. `drip(who: Address)`, signed by `who`, opens their trustline for the test dollar and mints them $1,000.

## A private bet, step by step

1. The browser derives note secrets and hidden accounts from the vault key.
2. A deposit puts one leaf per note, a hash of its secret, into a Merkle tree in the vault.
3. To bet, the browser rebuilds the tree from `leaves` and proves that one leaf in it is its own.
4. The fee account, an ordinary Stellar account for this market only, sends `spend` with the proof. The vault records the note's nullifier, a second hash of the secret, so the note cannot be spent again, and pays $10 into the hidden account's market balance.
5. Before the first bet the fee account sends `open`, which puts the hidden account on chain.
6. The browser signs the bet with the hidden account's ML-DSA key, and the fee account sends `bid` with that signature.

Notes taken out without a bet go the same way into the hidden account of market number 0, which does not exist, and that account approves `withdraw`.

## Who pays the fees

A hidden account is a contract, so it cannot send or pay. Its fee account does, with an Ed25519 key that has no say over the money. That account must not get XLM from a known wallet. The relayer in `web/src/relayer` pays in its place. The app finds it at `VITE_RELAYER_URL`:

1. It opens the fee account with 0 XLM and holds its reserve, 1 XLM, as a sponsor. The account signs that too.
2. It sends `spend` with the proof, which works for that hidden account only.
3. The fee account signs the transactions that open the hidden account and call the market, and the relayer wraps each in a fee-bump transaction.

It opens an account only for a note that is good and pays only for accounts it opened. Two notes with a new account cost about 0.06 XLM in fees on a local network, and the first bet, which also opens the hidden account, about 0.18 XLM. Without a relayer there are no private bets.

`scripts/testnet.sh relayer` runs one for the test network on port 8787, and `scripts/local.sh relayer` one for a local network. Each makes its own key and gets test XLM from friendbot, Stellar's test faucet. An app you run yourself looks for it there. It pays at most `RELAYER_DAILY_XLM` a day, 100 if unset, reserves included. Put no more XLM into its key than you can lose, and keep the key: it pays only for the accounts it opened itself.

To host one, bundle it into a single file with `npx rolldown src/relayer/main.ts --platform node --format cjs --no-code-splitting --file app.cjs` in `web`. The file needs Node 22.12 or newer and nothing else. Give it the `VITE_` settings of the app and its key in `RELAYER_SECRET`. `RELAYER_ORIGIN` is the one site whose pages may use it; unset, any may. Programs other than browsers can claim to be any site, so the daily sum stays the real limit. Run one process only, as the daily sum and the queue are kept in memory.

The app on https://attalu.xyz is built with `VITE_RELAYER_URL=https://relayer.attalu.xyz npm run build -- --mode testnet`.

## The proof

The proof says: I know the secret of a leaf under this root, and this is its nullifier. It is bound to one network, one vault and one receiver, so a copied proof is useless to anybody else.

It uses only hash functions and needs no trusted setup. It is about 41 KB, takes a few seconds or less to make in the browser, and costs about 161M of the 400M CPU instructions a Stellar transaction may use to check. The design follows the proof circuits of Logos Blockchain; the prover, the circuit and the checker are this project's code, and the prover's arithmetic is Plonky3's.

## Limits

| What | Limit |
|---|---|
| Question, and source | 8 to 200 bytes, and 4 to 200 bytes. A letter with accents can take more than one byte. |
| Rules | 20 to 2,000 bytes. |
| Closing time | At most 366 days ahead. |
| One order | 1 to 1,000,000 tickets. It meets at most 10 waiting orders and gives back the rest if more would match. |
| Waiting orders | 50 per person in a market, and 50 of one kind at one price. |
| One deposit in the app | 90 notes. |
| Notes in the vault | The tree has 32 levels. |

Known weaknesses:

- **Small orders can get in the way.** Ten tiny orders in front of a large one use up the ten matches of an order, so the buyer has to place the rest again and pay another fee. Fifty small orders fill a price and turn others away there.
- **A copied leaf stops a deposit.** Somebody who sees a deposit on its way can deposit one of its leaves first, for $10 that its owner can then spend. The whole deposit then fails with `LeafUsed`.
- **Two deposits at the same moment** get in each other's way, because each changes the root of the tree. One of them fails without moving money. The app asks the wallet again up to twice, and after that the person has to press **Try again**.
- **Whoever runs a relayer pays for everybody.** Strangers with enough notes can use up its daily sum, and then it pays for nobody until midnight UTC. It also moves one note at a time, so people wait for each other.
- **Somebody pays the rent of the code of hidden accounts.** All of them share it. The first call after it has less than 30 days left pays for 60: 4 XLM for the very first one on the test network, where opening an account costs 0.04 XLM otherwise. If nobody bets privately for weeks, that can pass the 3 XLM a relayer pays for one account in a day, and somebody has to call `open` with their own XLM once.
- **A busy day can outrun the price oracles.** RedStone keeps 10 prices. If it writes more than that between the closing time and the settling, the price is gone and people have to answer.
- **The issuer of the dollar could block results.** If it froze the oracle contract's balance, bonds could not be paid out, and a market that people answered would stay open.
- **Nobody is paid to settle a market.** Whoever wants the winnings has to press the button and pay the network fee.
- **The portfolio slows down with every market**, because it asks the node twice per market: 1.8 seconds with 81 markets on a local node.

## The test network today

> **Everything in this section is true only before mainnet.**

The contracts run on Stellar's public test network. The money is test money, the code is not audited, the three admins of the oracle contract are keys of this project, and an answer stands after one hour instead of a day. The project opened the first markets and placed the first orders itself. The project's key that issued the test dollar can still issue more of it without the faucet, and set the flags of anybody's trustline for it.

| Contract | Address |
|---|---|
| Market | `CDCX4IXN7W5FJV7DPOC6D2PQ36RPXWBXFDB7T5SE72OTCTUDRMDSC7ME` |
| Oracle | `CDWU4PVMRQDKUVUO3NXZFVAK5TQJTV5W3GKS4HJ6E2FD6DJ5HN75RCQU` |
| Vault | `CCVV2A2GT7YD3OTJQ3I3342WN2MFEUG7JLZP7FX2CI5TKQPW3E2FEA23` |
| Account | `CDQTOQWGFTUITBHBI4VSRKM3QZ27GFZLXMHJIITYTEPMISDYLWSLAW5P` |
| Test dollar | `CDJRGBV6JFJHFNWWLGWMUZWEFYFRM4LJXI3P5KIAXQZ7DOLOLNIY6II7` |
| Faucet | `CB4NCVFSQXKMSTERQCNRSEV6BVP6XAKRWD5MVMSHN64LWPSVCJVURU4T` |

To try it:

1. Set your wallet to the test network.
2. Press **Connect**, then press your address at the top.
3. Press **Get $1,000 of test dollars**. It also funds a new wallet with test XLM.

A new wallet gets its XLM from Stellar's test faucet (friendbot). On https://attalu.xyz the fees of hidden accounts are paid by our relayer, `https://relayer.attalu.xyz`, on rented web hosting. It refuses requests from the pages of any other site, so an app you run yourself needs [your own relayer](#who-pays-the-fees). It pays up to 100 XLM a day, and the count starts over whenever the host restarts it. While it is down, nobody can use the site to place a private bet, move notes or take money out. [What it sees](../privacy.md) is in the privacy notes.

## Run it yourself

The [README](../../README.md) has the commands for a local network and the tests. The words used here are defined in the [glossary](../../GLOSSARY.md).
