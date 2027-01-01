# Markets

## Tickets and prices

A market has two kinds of ticket, YES and NO. When the market is resolved, each ticket of the winning side pays $1 and each ticket of the other side pays nothing.

So a price reads as a chance. If you pay 60¢ for a YES ticket, you gain 40¢ if YES wins and lose 60¢ if NO wins. That is a fair deal only if YES is about 60% likely. The chance shown on a market is the middle of the YES prices that people offer to buy and sell at, or the only price on offer. The chart on the market page shows something else: the price of YES at each trade, so the two can differ.

## Limit orders and the order book

Every order has a price from 1¢ to 99¢: the most you pay when you buy, or the least you take when you sell. The part that meets a waiting order trades at once, at the waiting order's price. The rest waits in the order book until somebody takes it.

One order meets at most 10 waiting orders. If more would still match it, the rest is not bought or sold: its money goes back to your balance, or its tickets back to you, and you can place it again.

When you buy, your wallet pays for the whole order at your price. Whatever a cheaper match does not use goes to your [balance](#your-balance) right away.

### How YES at 60¢ matches NO at 40¢

Two buyers on opposite sides can trade with each other. If one bids 60¢ for YES and another 40¢ for NO, the two add up to $1. The market keeps that dollar and makes one new YES ticket and one new NO ticket.

Selling works the same way: an offer to sell YES at 40¢ is an offer to take NO at 60¢, paid with the YES ticket.

## Your balance

Money the market owes you stays in your balance inside the market: from sales, merged pairs, claims, cancelled orders, cheaper matches and the rest of an order that met 10 others. Your next order pays from the balance first, then from your wallet. Withdraw it in **Portfolio** at any time. The top of **Portfolio** adds up your cash, what your tickets would fetch at today's best offers, and what is waiting to be claimed.

## Merge a pair

One YES ticket and one NO ticket are a pair. A pair is always worth $1, whatever the result, and you can merge it back into $1 at any time. Use **Merge pairs** on the market page.

## Cancel an order

You can cancel a waiting order on the market page or in **Portfolio**. A buy order gives its money back to your balance, a sell order gives you your tickets back.

## When betting closes

From the closing time on, no new pairs are made. You can still buy and sell tickets that already exist. The market then waits for its result.

## Claim your winnings

Once the market is resolved, press **Claim** on the market page or in **Portfolio**. The app first cancels your waiting orders in that market, then claims; your wallet may ask you to sign each step. The money lands in your balance, free to bet or withdraw. Withdraw it from **Portfolio**.

## Who resolves a market

The market page says under **Resolved by** which of the two ways applies. Either way the result is set once and cannot be undone. There is no way to void a market. The market price never has a say.

### A price: three oracles

A price market asks whether BTC, ETH or XLM costs a given price or more at the closing time. A contract reads the last price from before that moment from **Reflector, RedStone and Chainlink** and takes the mean. The market page shows the exact condition the contract checks. If the question says something else, the condition counts.

Anyone can press **Settle by the oracles**, from five minutes after closing. Who presses it makes no difference to the result. The three prices must be within 2% of each other and at most 25 hours old. If that does not work out within a day of closing, people answer instead, as below.

Do it soon after closing: the oracles remember prices for less than a day.

### Anything else: an answer with a bond

1. After closing, anyone can answer YES or NO and puts down a **$20 bond**.
2. Whoever disagrees gives the other answer and puts down **twice** the last bond: $40, $80, $160, $320. Each answer starts the clock again. The market page shows until when.
3. If nobody disagrees in time, anyone can press **Resolve** and the last answer is the result.
4. After the fifth answer, **two of three admins** decide.

Everyone who gave the right answer gets the bond back and shares the bonds of those who were wrong, in proportion to what they put down. The money goes to your [balance](#your-balance).

The written rules are what everybody has to judge by. YES wins only if they say so. **In every other case NO wins**, also when the event is cancelled or late. The source says where anyone can look up the result.

**What you have to trust:** that somebody disagrees with a wrong answer in time, because an answer nobody disputes stands, true or not. If you hold tickets, look at the market once it has closed. After five answers you trust two of the three admins, who may hold tickets themselves. Answers are signed by your wallet, for all to see.

## Open a market

Anyone can open a market. You need public mode and a connected wallet, because your wallet signs it for all to see. Press **Open a market** on the **Markets** page. For **A price**, pick the asset, the price and the closing time; the app writes the question and the rules. For **An event**, fill in:

| Field | What to write |
|---|---|
| Question | One question with a yes or no answer. |
| What makes YES win | What has to happen, by when, and measured how. |
| Where people will check | A public page or publication that will show the result. |
| When betting closes | A time in the future, at most 366 days from now. |

The rules begin "YES wins only if:", so a "YES if" at the start of your own words is left out. You cannot change any of it later, so read it again before you sign. You pay only the network fee.
