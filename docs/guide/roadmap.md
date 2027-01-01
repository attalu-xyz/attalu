# Roadmap

Attalu runs on Stellar's test network today. These milestones take it to mainnet, and on with Stellar's move to post-quantum keys. The gaps they close are those listed in [the test network today](developers.md#the-test-network-today) and in [the limits](developers.md#limits).

| Milestone | What it delivers |
|---|---|
| **1. Testnet**<br>Done, 1 January 2027 | YES/NO markets with an order book. Private bets through a vault that checks a hash-only zero-knowledge proof on chain. Hidden accounts that sign with ML-DSA-44, and a relayer that pays their fees. |
| **2. Multi-outcome markets**<br>Next | One question with several answers, such as "Who wins the final?". Each answer is a YES/NO market in one group, and the written rules name exactly one winner: that answer resolves YES, every other NO. One screen shows the whole group, each answer with its price. |
| **3. Results without one admin**<br>Planned | An oracle for questions a public data source answers, and a dispute for the rest, with no judge, and where the market price never decides a result. |
| **4. Mainnet**<br>Planned | Every market above with real dollars, once an independent audit of the contracts and the proof is done. Relayers run by others, so that private bets go on when ours is down. Wallets tried by hand on mainnet. |
| **5. Post-quantum all the way**<br>Follows Stellar | Wallets, fee accounts and the relayer move to post-quantum signers as [Stellar's Quantum Preparedness Plan](https://stellar.org/blog/foundation-news/introducing-the-quantum-preparedness-plan) reaches accounts, in its second stage, planned for 2027. |

## Why this order

Multi-outcome markets come first because many questions people ask have more than two answers, and today each answer has to be opened as a market of its own.

Results follow because an admin who sets every result is the largest trust the app asks for. A staking dispute without a judge was built and tested, then parked: it needs a crowd that pays attention and money comparable to an attacker's. The design is in `sim/dispute.py` and the reasons in ADR 0003, both in the source code.

Mainnet comes when both are in and an independent audit has covered them, so that real money meets the app that is meant to last. The last step follows Stellar's own timeline.
