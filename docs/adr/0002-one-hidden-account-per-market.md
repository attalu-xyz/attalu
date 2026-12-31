# One hidden account per market

Private mode signs with a key derived from the recovery secret and the market number. Bets on different markets
cannot be tied together by their account, and one secret restores everything. Cost: money left in one hidden
account cannot be used in another market without going back through the vault in steps of $10.
Known gap: the private portfolio asks one RPC node about all hidden accounts of a user, so that node could tie them
together. The chain itself shows no link. Fixing it needs private reads or several nodes.
