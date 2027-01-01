# One hidden account per market

Private mode signs with a key (since [0005](0005-hidden-accounts-sign-with-ml-dsa.md) an ML-DSA one) derived from the recovery secret and the market number. Bets on different markets
cannot be tied together by their account, and one secret restores everything. Cost: money left in one hidden
account cannot be used in another market without going back through the vault in steps of $10.
Known gap: the private portfolio asks one RPC node about all hidden accounts of a user, so that node could tie them
together. The chain itself shows no link. Fixing it needs private reads or several nodes.
Notes taken out without a bet pass through one more account, number 0, which no market has. Withdrawals can be tied
together by it, and never share an account with a bet. One account for each withdrawal would hide that too, but every
account needs XLM of its own and the device would have to find them all again.
