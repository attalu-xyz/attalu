/** The demo's world: invented markets, made by replaying orders so that history, book and money agree. */
import { DOLLAR, type Side, type Signer } from "./exchange";
import { type MemoryExchange, memoryExchange } from "./memory";

const DAY = 86_400;
const HOUR = 3600;

const signer = (address: string): Signer => ({ address, sign: async (xdr) => xdr });

interface Story {
  question: string;
  rules: string;
  source: string;
  /** Days ago it opened, and days from now it closes (negative: it has). */
  opened: number;
  closes: number;
  /** Chance of YES at each trade, oldest first. */
  path: number[];
  result?: Side;
  /** The demo user takes this side of the last trade. */
  mine?: { side: Side; qty: number };
  /** The demo user leaves a buy order for YES this many cents under the last price. */
  myBid?: number;
}

const STORIES: Story[] = [
  {
    question: "Will the next community fund round back more than 40 projects?",
    rules: "YES if the published list of funded projects for the next round has 41 entries or more.",
    source: "fund.example/rounds",
    opened: 9,
    closes: 24,
    path: [40, 44, 43, 49, 55, 53, 58, 62],
    mine: { side: "yes", qty: 40 },
  },
  {
    question: "Will the next protocol upgrade pass on its first validator vote?",
    rules: "YES if the upgrade is accepted at the first scheduled vote, with no second vote being called.",
    source: "validators.example/votes",
    opened: 6,
    closes: 12,
    path: [70, 74, 72, 79, 83, 81, 86],
    myBid: 6,
  },
  {
    question: "Will the spring hackathon draw more than 300 submissions?",
    rules: "YES if the organisers' final count of accepted submissions is 301 or more.",
    source: "hackathon.example/spring",
    opened: 8,
    closes: 45,
    path: [52, 47, 45, 38, 41, 33, 31],
    mine: { side: "no", qty: 25 },
  },
  {
    question: "Will daily smart contract calls pass 2 million before this market closes?",
    rules: "YES if the explorer shows any single day with more than 2,000,000 contract calls before closing.",
    source: "explorer.example/stats",
    opened: 5,
    closes: 70,
    path: [18, 21, 19, 24, 22, 27],
  },
  {
    question: "Will an open-source wallet win the ecosystem design award this season?",
    rules: "YES if the announced winner of the design award publishes its full source code on that day.",
    source: "awards.example/design",
    opened: 2,
    closes: 30,
    path: [50, 46, 51],
  },
  {
    question: "Will the community call have more than 500 people watching live?",
    rules: "YES if the stream's peak live viewer count shown after the call is 501 or more.",
    source: "calls.example/community",
    opened: 10,
    closes: -1,
    path: [45, 52, 57, 61, 66, 72, 78],
    mine: { side: "yes", qty: 15 },
  },
  {
    question: "Will the builder meetup series reach 20 cities this quarter?",
    rules: "YES if the organisers' event page lists meetups held in at least 20 different cities.",
    source: "meetups.example/series",
    opened: 14,
    closes: -2,
    path: [35, 32, 28, 22, 19, 14],
  },
  {
    question: "Will the test network reset finish without the date being moved?",
    rules: "YES if the reset happens on the first announced date and no new date is published before it.",
    source: "status.example/testnet",
    opened: 15,
    closes: -5,
    path: [66, 70, 75, 81, 88, 93],
    result: "yes",
    mine: { side: "yes", qty: 30 },
  },
  {
    question: "Will the grant applications close with more than 150 entries?",
    rules: "YES if the programme's published total of complete applications is 151 or more.",
    source: "grants.example/totals",
    opened: 20,
    closes: -8,
    path: [55, 48, 37, 26, 15, 9],
    result: "no",
  },
];

export interface DemoWorld {
  exchange: MemoryExchange;
  /** One of the three. */
  admin: Signer;
  /** The demo user's wallet. */
  me: Signer;
}

/** `latency` slows every call once the world has been built. */
export async function demoWorld(latency = 0): Promise<DemoWorld> {
  const admin = signer("GDEMOADMIN7QK2R8ZC4V5N6M3J9HWT1XBFSPLDEA5YU8G2AAAAADMIN");
  const me = signer("GDEMOYOU4MZ8P3W7K2N9C5V6B1XQHTJRLFSDA8E3G5Y7U2AAAAAAAYOU");
  const today = Math.floor(Date.now() / 1000);
  let past: number | null = today;
  const exchange = memoryExchange({
    admins: [admin.address, "GDEMOADMINTWO", "GDEMOADMINTHREE"],
    price: (asset) => ({ BTC: 49_480n, ETH: 1_617n })[asset]?.valueOf() ?? null,
    now: () => past ?? Math.floor(Date.now() / 1000),
    delay: () => new Promise((done) => (past === null && latency ? setTimeout(done, latency) : done())),
  });
  const crowd = ["ONE", "TWO", "THREE", "FOUR", "FIVE", "SIX"].map((n) => signer(`GDEMOTRADER${n}`));
  for (const who of crowd) exchange.mint(who.address, 100_000n * DOLLAR);
  exchange.mint(me.address, 500n * DOLLAR);
  const trader = (n: number) => crowd[n % crowd.length] as Signer;

  // Oldest first, so that the newest market has the highest number.
  for (const [m, story] of [...STORIES].sort((a, b) => b.opened - a.opened).entries()) {
    const opened = today - story.opened * DAY;
    const closesAt = today + story.closes * DAY;
    past = opened;
    const { question, rules, source, path, mine } = story;
    const id = await exchange.open(trader(m), { question, rules, source, closesAt });
    const step = (Math.min(today, closesAt) - opened - 2 * HOUR) / path.length;
    for (const [i, yes] of path.entries()) {
      past = Math.floor(opened + HOUR + i * step);
      const qty = mine && i === path.length - 1 ? mine.qty : 10 + ((i * 17 + m * 7) % 60);
      const taken: Side = mine && i === path.length - 1 ? mine.side : "no";
      const taker = mine && i === path.length - 1 ? me : trader(i + m + 1);
      const price = (side: Side) => (side === "yes" ? yes : 100 - yes);
      const maker = taken === "yes" ? "no" : "yes";
      await exchange.place(trader(i + m), id, { action: "buy", side: maker, price: price(maker), qty });
      await exchange.place(taker, id, { action: "buy", side: taken, price: price(taken), qty });
    }
    const last = path.at(-1) as number;
    for (const [depth, qty] of [
      [2, 40],
      [4, 90],
      [7, 150],
    ] as const) {
      const bid = (side: Side, price: number) =>
        price > 0 && exchange.place(trader(m + depth), id, { action: "buy", side, price, qty });
      await bid("yes", last - depth);
      await bid("no", 100 - last - depth);
    }
    // The maker of the first trade holds YES and offers some of it.
    const ask = { action: "sell", side: "yes", price: Math.min(last + 3, 99), qty: 8 } as const;
    await exchange.place(trader(m), id, ask);
    if (story.myBid) {
      await exchange.place(me, id, { action: "buy", side: "yes", price: last - story.myBid, qty: 20 });
    }
    if (story.result) {
      past = closesAt + HOUR;
      const who = trader(m + 2);
      await exchange.answer(who, id, story.result);
      past += 2 * HOUR;
      await exchange.settle(who, id);
    }
  }
  past = null;
  return { exchange, admin, me };
}
