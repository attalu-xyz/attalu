# Glossary

- **Market**: one yes/no question with written rules. YES wins only if the rules say so; in every other case NO wins.
- **Ticket**: a claim on one side of a market. Pays $1 if its side wins, else nothing. _Avoid_: share, token, contract.
- **Pair**: one YES and one NO ticket. Always worth $1 together; can be **merged** back into $1 at any time.
- **Order**: "buy" or "sell" some tickets of a side at a price of 1 to 99 cents. On chain every order is a bid; selling YES at 40¢ is a bid for NO at 60¢ paid with the ticket. Only the exchange adapter knows that.
- **Resting order**: the part of an order that is not matched yet.
- **Balance**: dollars an account holds inside the market contract, free to bet or withdraw.
- **Resolve**: the admin sets the result. Temporary; a staking dispute may replace it.
- **Vault**: the contract that pays for bets without showing which depositor paid.
- **Note**: $10 in the vault, spendable once with a zero-knowledge proof. _Avoid_: coin, UTXO.
- **Public mode**: bets are signed by the user's own wallet; anyone can see who bet.
- **Private mode**: bets are signed by a **hidden account**, a fresh key made in the browser for one market and paid from the vault. The bet, its size and its price are still public; who is behind it is not.
- **Hidden account**: a contract that approves what the browser's ML-DSA key for that market signed. It holds the money and the tickets.
- **Fee account**: the ordinary Stellar account that sends the calls of one hidden account and pays for them. It cannot touch the money.
- **Relayer**: a server that pays the network fees of hidden accounts, so that no known wallet has to. It cannot touch their money.
- **Vault key**: the secret, kept as a file or as twelve words, that all notes and hidden accounts are derived from. Losing it loses the money.
