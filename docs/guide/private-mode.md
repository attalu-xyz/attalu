# Private mode

Press the sun at the top of the page to switch to private mode. The page goes dark, and your bets are paid from the vault instead of your wallet.

**Private mode hides who paid for a bet. It hides nothing else, and a small crowd hides little.**

## How the vault works

The vault is one pot that everybody deposits into, in notes of $10.

1. **Deposit.** Your wallet buys notes. Everybody can see that you did, and how many. One deposit takes up to 90 notes.
2. **Prove.** When you bet, your browser proves that you own an unspent note, without saying which one.
3. **Move.** The vault pays $10 for that note to a hidden account.
4. **Bet.** The hidden account bets.

## Your vault key

The vault does not record whose notes are whose. Only your vault key opens yours. Your first deposit makes the key on your device, and you must keep a copy before the money moves:

- **As a file**: the app downloads `vault-key.txt`. Check that it is in your downloads, then press **I have the file**. Nothing is deposited before that.
- **As words**: write down the 12 words in order. They are not your wallet's phrase.

**If you lose the key, you lose your notes and everything in your hidden accounts.** Clearing this browser's data deletes it, and your wallet cannot bring it back. Anyone who gets the key can take the money and see your private bets. The browser stores it as plain text.

To use your vault on another device, open **Vault**, press **I already have a key**, then choose the file or type the words. If a device already holds a key, the new one replaces it, so keep a copy of the old one first.

## One hidden account per market

A hidden account obeys a fresh key that your browser derives from the vault key, one for each market. That key signs your bets in that market, so your bets in different markets share no account.

The key is an ML-DSA key, a kind of signature made to withstand quantum computers. Your own wallet, and the small account that pays the network fees of a hidden account, still use Stellar's usual signatures. If you bet privately in a market before hidden accounts had such keys, you keep your old account there.

## Place a private bet

1. In **Vault**, deposit at least as much as you want to bet. In private mode, first press **Check my wallet's balance**.
2. Switch to private mode and open a market.
3. Fill in your order. The ticket says how many $10 notes to move. You can move more.
4. Press the button. For each note your browser makes a proof and sends it, then the bet goes out. Keep the tab open; other screens of the app are fine, and the market shows how far it got when you come back. If a step fails, you can try it again, and no note moves twice. If you change the order instead, the ticket counts the money already moved, and the button moves only what is still missing.

What you do not spend stays in that market's hidden account, ready for your next bet there.

## Get your money out

### Notes you have not used

In **Vault**, press **Take money out**, choose how much, and give an address. It works in both modes. Your browser proves each note as for a bet, a hidden account made only for this receives the money, and that account sends it on.

Your own wallet is a possible address. Everybody then sees how much of your deposit came back, and can guess that the rest was bet. All the money you take out this way passes through the same hidden account, so it can be tied together.

If the last step fails, the money waits in that account. Send it from **Portfolio** in private mode.

### Money in your hidden accounts

In private mode, **Portfolio** lists what your hidden accounts hold. Claim winnings, then withdraw to any address that can already hold the dollar. Money in one hidden account cannot be used in another market; to move it, withdraw it and deposit again.

**The address you withdraw to can give you away.** A fresh address keeps the bet private. Your known wallet tells everybody that the bet was yours, and several hidden accounts paying one address ties those bets together.

## What still leaks

**Visible to everybody on chain:**

- Each bet: market, side, size, price and time. Claims and payouts too.
- Your deposits: your wallet, how many notes, when.
- Each move from the vault: which hidden account got $10, and when. It also shows that the note was deposited before that moment.

**What makes you easier to guess:**

- **A small crowd.** You hide among the deposits of others. The number on the **Vault** page counts every deposit ever made, including yours and notes already spent. With few deposits, guessing is easy.
- **Timing and amounts.** If you deposit seven notes and one hidden account soon receives seven, anyone can guess. Deposit early, and do not move everything at once.

**Whoever pays the fees.** Hidden accounts have no money for network fees, and your wallet must not pay them. A service does it instead. It sees your IP address and your hidden accounts, so it can tie them to each other. It learns your wallet only if you send money from a hidden account to it, which the chain shows to everybody. It cannot touch your money.

**The RPC node.** The app reads the chain through an RPC node, and that node can learn more than the chain shows. It sees your IP address, so it can tie your wallet's deposit to your hidden accounts. It is asked about your unspent notes, though not beside a public bet, and about all your hidden accounts together, and in private mode about your wallet's balance only once you ask to deposit. A VPN or Tor hides your address but not the timing of the requests. Your own node closes these leaks.

The full list, including what your wallet learns, is in [the privacy notes](../privacy.md).
