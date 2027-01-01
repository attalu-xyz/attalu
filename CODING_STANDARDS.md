# Coding standards

What a reviewer checks by judgement. Formatting, types and the direction of imports are checked by `npm run check`.

## Words on screen

- **Every screen reads as the mainnet product.** What is true only before mainnet (test money, no audit) goes in the
  bar on top, `web/src/app/NetworkBar.tsx`, and in "The test network today" of `docs/guide/developers.md`.
- **The roadmap may name mainnet as a milestone**, on the landing page and in `docs/guide/roadmap.md`: it is a plan,
  not a fact of today.
- **A privacy claim names what is hidden and what is not**: who paid for the bet is hidden, among the vault's depositors;
  the bet itself is public. The proof is post-quantum, because it rests on hash functions only, and so are the signatures
  of hidden accounts, which are ML-DSA. Wallets, fee accounts and Stellar itself are not, so say it of those two and
  never of the whole app. Nobody has checked that the app is anonymous or audited, or how many
  bits of security it has, so it claims none of these.
- The words are those of [GLOSSARY.md](GLOSSARY.md), in the app, the docs and the code.
- The theme borrows a mood from Dune, and none of its names, images or quotes.

## Behaviour

- A change in behaviour updates `docs/guide` in the same commit.
- Written rules decide a market: YES if they say so, otherwise NO. There is no third result, and the market price has no
  part in it.
- The sun is the only switch between public and private mode: large on the landing page, small at the top right on every
  other screen, where it stays in place when the mode changes. The landing page has no wallet button.

## Style

- Colours, spaces, radii, durations and font sizes come from `web/src/ui/tokens.css`.
