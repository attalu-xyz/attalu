# Roadmap

Attalu runs on Stellar's test network today. These milestones take it to mainnet, and on with Stellar's move to post-quantum keys. The gaps they close are those listed in [the test network today](developers.md#the-test-network-today) and in [the limits](developers.md#limits).

## Done

### Testnet, 1 January 2027

YES/NO markets with an order book. Private bets through a vault that checks a hash-only zero-knowledge proof on chain. Hidden accounts that sign with ML-DSA-44, and a relayer that pays their fees.

### Results without one admin, first version, 1 January 2027

Three price oracles settle markets on a price, and people answer all others with a bond that doubles with every dispute. It came early, because an admin who sets every result was the largest trust the app asked for.

What is left of that trust is in [who resolves a market](markets.md#who-resolves-a-market): after five answers two of three admins decide, and today all three are ours. Still to come: admins who are not us, more assets, and markets that settle without anybody pressing a button.

## Next

### Multi-outcome markets

One question with several answers, such as "Who wins the final?". Each answer is a YES/NO market in one group, and the written rules name exactly one winner: that answer resolves YES, every other NO. One screen shows the whole group, each answer with its price.

It comes first because many questions people ask have more than two answers, and today each answer has to be opened as a market of its own.

### Mainnet

Every market above with real dollars, once an independent audit of the contracts and the proof is done. Relayers run by others, so that private bets go on when ours is down. Wallets tried by hand on mainnet.

It comes when multi-outcome markets and results are in and the audit has covered them, so that real money meets the app that is meant to last.

### Post-quantum all the way

Wallets, fee accounts and the relayer move to post-quantum signers as [Stellar's Quantum Preparedness Plan](https://stellar.org/blog/foundation-news/introducing-the-quantum-preparedness-plan) reaches accounts, in its second stage, planned for 2027. This step follows Stellar's own timeline.
