# Hidden accounts sign with ML-DSA

The proof that pays for a private bet is post-quantum, but the hidden account that then held the money signed with
Ed25519, which a quantum computer could forge. Since protocol 30 a contract can check ML-DSA (FIPS 204), so a hidden
account is now a contract, `contracts/account`, that approves a call if its ML-DSA-44 key signed it. Level 44, because
the vault key behind it has 128 bits anyway.

Its address is a hash of its public key. So the vault can pay it before it is on chain, and nobody can open it with
another key. It opens with its first call that needs it.

A contract cannot send a transaction or pay for one. A second key for each market does, the **fee account**, an ordinary
Stellar account with Ed25519. Whoever forged its signature would get its XLM and nothing else. What
[0004](0004-a-relayer-pays-for-hidden-accounts.md) says of opening and paying for hidden accounts is now true of these.

Not covered: wallets, fee accounts and the network's own consensus still use Ed25519. So the claim is about the proof
and the hidden accounts, never the whole app.

A market where somebody already had an Ed25519 hidden account keeps that one, as bets and tickets cannot move to another
account. The app asks the node for it once for each market.

The app signs only the call it is about to send, compared byte by byte, because the list of what needs a signature
comes from the RPC node.
