# No backend

The web app talks to Stellar RPC only. Prices, order books and accounts come from contract views, trades from
contract events. A server that sees who asks for what would know more than the chain shows and weaken private mode.
One exception, for fees: [0004](0004-a-relayer-pays-for-hidden-accounts.md).
Cost: trade history reaches back only as far as the RPC node keeps events (about a week).
