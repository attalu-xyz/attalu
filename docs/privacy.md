# Privacy

## Private mode: what leaks

Private mode hides which depositor paid for a bet. It hides nothing else. The code is not audited.

**Public on chain, for everybody**

- The bet itself: market, side, size, price and time. The claim and the payout too.
- Your deposit: your wallet, how many $10 notes, when.
- Each move from the vault: which hidden account got $10, when, and a tree root. The root shows that the note
  was deposited before that moment.
- Which fee account sends the calls of a hidden account. Each has its own, so this ties no two of them.

**What narrows the crowd**

- You hide among the deposits of others. The number on screen counts every deposit ever made, also yours and
  notes already spent. With few deposits, guessing is easy.
- Timing and amounts. If your wallet deposits seven notes and soon after one hidden account receives seven, or
  you move a note right after depositing it, anybody can guess. Deposit early, and do not move all at once.

**The RPC node**

The app reads the chain through an RPC node, and that node can learn much more than the chain shows.

- It sees your IP address. It gets your deposit, signed by your wallet, and the moves and calls of your hidden
  accounts from the same place, so it can tie them together.
- It is asked whether each of your unspent notes is spent, by the vault screen and by the ticket of a private bet,
  never beside a public one. When one of them is spent later, it knows that the note was yours.
- It is asked about your hidden accounts, the portfolio about all of them together, with the one that notes are
  taken out through.
- The vault screen asks for the balance of your connected wallet, to show what you can deposit. In private
  mode it asks only after you press **Check my wallet's balance**, and the node can tie that to the rest. The
  market and portfolio screens do not ask, in private mode.

A VPN or Tor hides your IP address, not the timing of these requests. Your own node closes these leaks.

**Your wallet**

It learns that you use this app, and may tell its maker's servers. It signs your deposits and public bets, and is
never asked about hidden accounts.

**Fees**

Your wallet never pays for a hidden account. Either friendbot does, on local and test networks, with a little XLM for
each new fee account, or a relayer, if the app is set up with one. The chain shows the fee account being created just
before the first move, and by whom.

- Friendbot sees your IP address and the address of the fee account, which the chain ties to one hidden account, once
  for each.
- The relayer sees your IP address and everything your hidden accounts send: moves from the vault, bets, claims and
  withdrawals. So it can tie your hidden accounts to each other. It is not told about your wallet or your deposits, but
  a withdrawal names the address it goes to, as it does on the chain. It cannot take your money or change a bet,
  but it can refuse to send one. Ours writes down nothing itself, but it runs on rented web hosting, whose
  server may log your IP address and the time of each request. You have to trust us and the host on that.

**Paying out**

Money sent from a hidden account to an address people know as yours tells them the bet was yours. Sending
several hidden accounts to one address ties those bets to each other.

Notes taken out without a bet all go through one hidden account, which never bets. Everybody sees the vault pay it
and it pay each address, so these payments are tied to each other, and to you if one goes to your known wallet. The
chain does not tie them to your bets, unless both pay one address. Taking out soon after depositing, or the same
number of notes, is easy to guess.

**This device**

The vault key is stored in this browser as plain text, with a note of moves not yet finished. Anyone who
can read it can take the money and see every private bet.
