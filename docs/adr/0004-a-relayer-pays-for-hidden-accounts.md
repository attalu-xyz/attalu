# A relayer pays for hidden accounts

_Since [0005](0005-hidden-accounts-sign-with-ml-dsa.md) the account it opens and pays for is the fee account of a hidden
account, and it pays for a sixth call, which puts the hidden account on chain._

Stellar charges fees and a reserve in XLM, and XLM sent from a known wallet would tie it to the hidden account. So a
relayer pays: a small server with a key of its own, `web/src/relayer`. It only uses what Stellar has: sponsored reserves
(CAP-33) open a hidden account with 0 XLM, and fee-bumps (CAP-15) pay for its calls. It sends `spend` itself, which
anybody may. No contract knows about it.

It is an exception to [no backend](0001-no-backend.md), and the same on every network. Until 1 January 2027 the app
asked friendbot where it had no relayer. That tested a road which mainnet does not have, so friendbot now only gives
test XLM to new wallets and to the key of a relayer. The relayer cannot take or redirect money, as proofs name their
receiver and hidden accounts sign their calls. It can refuse, and it sees the IP address and the hidden account of
whoever asks.

To limit what strangers can spend of its XLM, it opens an account only for a note that is good, pays only for accounts it
opened, only for the five calls a hidden account makes in the market, up to 3 XLM a day each, and stops at a daily sum.

Considered: OpenZeppelin's hosted Channels pays fees for free, but its documents leave open whether it can sponsor an
account, without which a hidden account cannot sign, and it needs an API key that a web page would give away. Signing
authorization entries in place of transactions saves the fee-bump and not the account: the network refuses a signature
of an address that has none (tried on protocol 30). Taking the fee out of the note needs a change of the vault; for now
whoever runs the relayer pays.
