# Start here

Attalu is a yes-or-no prediction market on Stellar. Each market asks one question with written rules. You buy tickets for YES or NO, and each ticket of the winning side pays $1.

You can bet in two modes:

- **Public**: your wallet signs your bets, and anyone can see who bet.
- **Private**: a shared vault pays for your bet, so the chain shows the bet but not which depositor is behind it. Read [what private mode does and does not hide](private-mode.md#what-still-leaks) before you rely on it.

**Three price oracles resolve markets on a price. In all others people answer, with money at stake**, and an answer that nobody disputes in time stands. See [who resolves a market](markets.md#who-resolves-a-market).

In the demo (`?demo` at the end of the address) the money and the markets are made up, and a reload starts over: bets, claims and vault deposits are gone.

## Your first bet

### 1. Connect a wallet

Press **Connect** at the top and pick your wallet. The app offers Varial, xBull and, on the public and test networks, Albedo. The wallet signs what you do in public. It never gives the app its keys.

### 2. Get dollars

Your wallet needs dollars to buy tickets and a little XLM for network fees. On the test network the app can hand you both; see [the test network](developers.md#the-test-network-today).

### 3. Pick a market

Open **Markets**. Each open market shows the chance of YES and what one ticket of each side costs now. Before you buy, open the market and read its **Rules** and **Source**. They decide who wins.

### 4. Buy

On the market page (on a phone, press the buy button at the bottom; messages show above it):

1. Choose **Yes** or **No**, then **Buy**.
2. Enter an amount in dollars or in tickets. You buy whole tickets only. Amounts and prices are whole numbers: anything after a decimal point or comma is dropped.
3. Take the best price, or set your own.
4. Read the summary: what you pay, and what you get if your side wins.
5. Press the button and sign in your wallet.

If nobody sells at your price, your order [waits in the book](markets.md#limit-orders-and-the-order-book). Your tickets and waiting orders are listed under **Portfolio**.
