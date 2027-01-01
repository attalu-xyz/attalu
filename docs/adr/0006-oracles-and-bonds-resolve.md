# Price oracles and bonded answers resolve markets

One admin resolved everything ([ADR 0003](0003-an-admin-resolves.md)). Now a contract of its own, `contracts/oracle`, is
the market's admin, so the market contract did not change.

- **A price** is the mean of Reflector, RedStone and Chainlink, each asked for its last price from before the closing
  time. All three keep some history, so whoever settles cannot pick a better moment. They must be within 2% of each other:
  a mean alone would follow one broken oracle anywhere. A median would not need that, but the owner chose the mean.
- **Everything else** is answered by people with a bond, doubled by whoever disagrees. Bonds are dollars, not tickets as
  in the staking design of commit 937bc2e, which the owner found confusing and which moved prices.
- **After five answers two of three admins decide.** Without that end, the side with more money wins (`sim/dispute.py`).
  It costs trust: two admins together can decide any market that somebody takes through five rounds, for $620 in bonds.
- **A price market without three usable prices** goes to people after a day. By then Reflector has forgotten the price.

What is still weak: an answer nobody looks at stands, true or not. The admins' keys can be lost, and then a market in its
last round stays open.
