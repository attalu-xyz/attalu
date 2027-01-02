# Roadmap

Attalu runs on Stellar's test network today. The milestones below take it to mainnet, then follow Stellar's move to post-quantum keys. Each one closes a gap listed in [the test network today](developers.md#the-test-network-today) or in [the limits](developers.md#limits).

## Done

### Testnet, 1 January 2027

The first version runs on testnet: YES/NO markets with an order book, private bets paid from a vault that checks a hash-only zero-knowledge proof on chain, hidden accounts that sign with ML-DSA-44, and a relayer that pays their fees.

### Results without one admin, first version, 1 January 2027

Three price oracles settle markets on a price. Every other market is answered by people who put up a bond, and each dispute doubles it. We did this early because one admin setting every result was the biggest thing the app asked you to trust.

Some of that trust is still there, as [who resolves a market](markets.md#who-resolves-a-market) explains: after five answers, two of three admins decide, and today all three are us. Still to come are admins who are not us, more assets, and markets that settle without anyone pressing a button.

## Next

### Multi-outcome markets

A market will be able to ask one question with several answers, such as "Who wins the final?". Each answer is a YES/NO market in the same group, and the written rules name exactly one winner: that answer resolves YES and every other one NO. One screen shows the whole group, with a price for each answer.

This comes first because many questions people ask have more than two answers, and today each answer has to be opened as a separate market.

### Mainnet

Mainnet brings every market above to real dollars. Before that, the contracts and the proof need an independent audit, other people need to run relayers so private bets keep working when ours is down, and wallets need to be tried by hand on mainnet.

It comes after multi-outcome markets and results are in and the audit has covered them, so that real money only goes into the version of the app we mean to keep.

### Post-quantum all the way

Wallets, fee accounts and the relayer will move to post-quantum signers when [Stellar's Quantum Preparedness Plan](https://stellar.org/blog/foundation-news/introducing-the-quantum-preparedness-plan) reaches accounts in its second stage, planned for 2027. This step moves at Stellar's pace.
