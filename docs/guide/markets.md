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

**One admin, a person, sets the result: YES or NO.** This can happen only from the closing time on, only once, and it cannot be undone. There is no appeal and no way to void a market. An admin who holds tickets in a market could decide it in their own favor, and if the admin's key is lost, unresolved markets stay frozen.

The written rules are what the admin has to judge by, and what you can hold the admin to. YES wins only if the rules say so. **In every other case NO wins**, also when the event is cancelled or late. The source says where anyone can look up the result.

## Open a market

Anyone can open a market. You need public mode and a connected wallet, because your wallet signs it for all to see. Press **Open a market** on the **Markets** page and fill in:

| Field | What to write |
|---|---|
| Question | One question with a yes or no answer. |
| What makes YES win | What has to happen, by when, and measured how. |
| Where people will check | A public page or publication that will show the result. |
| When betting closes | A time in the future, at most 366 days from now. |

The rules begin "YES wins only if:", so a "YES if" at the start of your own words is left out. You cannot change any of it later, so read it again before you sign. You pay only the network fee.
