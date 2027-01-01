// @vitest-environment node
/** Behaviour through `Exchange` only, so that every adapter answers to the same tests. */
import { beforeEach, describe, expect, it } from "vitest";
import { CENT, DOLLAR, type Exchange, type Order, type Refusal, type Side, type Signer } from "./exchange";
import { memoryExchange } from "./memory";

export interface Harness {
  exchange: Exchange;
  admins: Signer[];
  /** A new person with $1000 in the wallet. */
  person(): Promise<Signer>;
  now(): number;
  until(at: number): Promise<void>;
}

const START = 1000n * DOLLAR;
const cents = (n: number) => BigInt(n) * CENT;
const buy = (side: Side, price: number, qty: number): Order => ({ action: "buy", side, price, qty });
const sell = (side: Side, price: number, qty: number): Order => ({ action: "sell", side, price, qty });
const refused = (call: Promise<unknown>, refusal: Refusal) => expect(call).rejects.toMatchObject({ refusal });

export function describeExchange(name: string, make: () => Promise<Harness>) {
  describe(name, () => {
    let h: Harness;
    let x: Exchange;
    let [a, b, c] = [] as unknown as [Signer, Signer, Signer];
    let id: number;
    let closesAt: number;

    const open = () =>
      x.open(a, {
        question: "Will it rain?",
        rules: "YES if the station reports any rain.",
        source: "weather.example",
        closesAt,
      });
    const account = (who: Signer) => x.account(who.address);
    /** Dollars gone from the wallet and not held for them here. */
    const spent = async (who: Signer) => {
      const { wallet, balance } = await account(who);
      return START - wallet - balance;
    };
    const has = async (who: Signer) => {
      const p = (await account(who)).positions.find((p) => p.marketId === id);
      return [p?.yes ?? 0, p?.no ?? 0];
    };
    const pairs = async () => (await x.market(id)).pairs;
    const close = () => h.until(closesAt);
    /** Somebody else answers, and nobody disagrees. */
    const resolve = async (side: Side) => {
      const who = await h.person();
      await x.answer(who, id, side);
      await h.until((await x.resolution(id)).answer?.deadline as number);
      expect(await x.settle(who, id)).toBe(side);
    };

    beforeEach(async () => {
      h = await make();
      x = h.exchange;
      [a, b, c] = [await h.person(), await h.person(), await h.person()];
      closesAt = h.now() + 3600;
      id = await open();
    });

    it("lists markets newest first", async () => {
      const second = await open();
      expect((await x.markets()).slice(0, 2).map((m) => m.id)).toEqual([second, id]);
      expect(await x.market(id)).toMatchObject({ creator: a.address, result: null, pairs: 0, closesAt });
    });

    it("makes pairs from two bids and returns the better price", async () => {
      const rest = (await x.place(a, id, buy("yes", 60, 100))).order;
      expect(rest).not.toBeNull();
      expect(await x.place(b, id, buy("no", 45, 30))).toEqual({ order: null, unfilled: 0 });
      expect([await has(a), await has(b), await pairs()]).toEqual([[30, 0], [0, 30], 30]);
      expect([await spent(a), await spent(b)]).toEqual([cents(6000), cents(1200)]);
      expect((await account(b)).balance).toBe(cents(150));
      const mine = await account(a);
      expect(mine.orders).toEqual([{ id: rest, marketId: id, ...buy("yes", 60, 70) }]);
      expect(await x.account(a.address, id)).toEqual(mine);
      expect(await x.account(a.address, id + 1)).toEqual({ ...mine, positions: [], orders: [] });
      expect((await x.market(id)).bestBid).toEqual({ yes: 60, no: null });
      expect(await x.book(id, "yes")).toEqual({ bids: [{ price: 60, qty: 70 }], asks: [] });
      expect(await x.book(id, "no")).toEqual({ bids: [], asks: [{ price: 40, qty: 70 }] });
      expect(await x.trades(id)).toEqual([{ at: expect.any(Number), yesPrice: 60, qty: 30 }]);
    });

    it("matches the best price first, then the oldest order", async () => {
      const people = [a, b, c, await h.person()];
      for (const [i, price] of [50, 55, 55, 52].entries()) {
        await x.place(people[i] as Signer, id, buy("yes", price, 10));
      }
      const taker = await h.person();
      await x.place(taker, id, buy("no", 48, 25));
      expect(await Promise.all(people.map(async (p) => (await has(p))[0]))).toEqual([0, 10, 10, 5]);
      expect(await spent(taker)).toBe(cents(20 * 45 + 5 * 48));
    });

    it("moves a ticket from seller to buyer", async () => {
      await x.place(a, id, buy("yes", 60, 50));
      await x.place(b, id, buy("no", 40, 50));
      await x.place(a, id, sell("yes", 70, 20));
      expect(await has(a)).toEqual([30, 0]);
      await x.place(c, id, buy("yes", 75, 20));
      expect([await has(c), await spent(c)]).toEqual([[20, 0], cents(1400)]);
      expect([(await account(a)).balance, await pairs()]).toEqual([cents(1400), 50]);
      // A resting buyer, then a seller who asked less than offered.
      await x.place(c, id, buy("no", 35, 10));
      await x.place(b, id, sell("no", 30, 10));
      expect([await has(c), (await account(b)).balance, await pairs()]).toEqual([[20, 10], cents(350), 50]);
      expect((await x.trades(id)).map((t) => t.yesPrice)).toEqual([60, 70, 65]);
    });

    it("burns a pair when two holders sell", async () => {
      await x.place(a, id, buy("yes", 60, 50));
      await x.place(b, id, buy("no", 40, 50));
      await x.place(a, id, sell("yes", 70, 20));
      await x.place(b, id, sell("no", 25, 20));
      expect([await has(a), await has(b), await pairs()]).toEqual([[30, 0], [0, 30], 30]);
      expect([(await account(a)).balance, (await account(b)).balance]).toEqual([cents(1400), cents(600)]);
    });

    it("changes nothing when you trade with yourself", async () => {
      await x.place(a, id, buy("yes", 60, 10));
      await x.place(a, id, buy("no", 40, 10));
      await x.place(a, id, sell("yes", 60, 10));
      await x.place(a, id, sell("no", 40, 10));
      expect([await has(a), await spent(a), await pairs()]).toEqual([[0, 0], 0n, 0]);
    });

    it("makes no new pairs from the closing time on, but tickets still change hands", async () => {
      await x.place(a, id, buy("yes", 50, 10));
      await x.place(a, id, buy("no", 50, 10));
      await x.place(b, id, buy("yes", 60, 5));
      await close();
      expect((await x.book(id, "no")).asks).toEqual([]);
      expect((await x.place(c, id, buy("no", 50, 5))).order).not.toBeNull();
      expect(await pairs()).toBe(10);
      // A seller meets resting cash, and a buyer a resting seller.
      expect((await x.place(a, id, sell("yes", 55, 5))).order).toBeNull();
      await x.place(a, id, sell("yes", 70, 5));
      expect((await x.book(id, "yes")).asks).toEqual([{ price: 70, qty: 5 }]);
      expect((await x.place(c, id, buy("yes", 70, 5))).order).toBeNull();
      expect([await has(b), await has(c), await pairs()]).toEqual([[5, 0], [5, 0], 10]);
    });

    it("pays from the balance first, merges and withdraws", async () => {
      await x.place(a, id, buy("yes", 60, 10));
      await x.place(a, id, buy("no", 40, 10));
      await refused(x.merge(a, id, 11), "not-enough-tickets");
      await refused(x.merge(a, id, 0), "bad-input");
      await x.merge(a, id, 4);
      expect([await has(a), (await account(a)).balance, await pairs()]).toEqual([[6, 6], 4n * DOLLAR, 6]);
      const before = (await account(a)).wallet;
      await x.place(a, id, buy("yes", 50, 1));
      expect(await account(a)).toMatchObject({ wallet: before, balance: 4n * DOLLAR - cents(50) });
      expect(await x.withdraw(a, a.address)).toBe(4n * DOLLAR - cents(50));
      expect(await x.withdraw(a, a.address)).toBe(0n);
      expect(await account(a)).toMatchObject({ balance: 0n, wallet: before + 4n * DOLLAR - cents(50) });
    });

    it("gives back what a cancelled order held, to its owner only", async () => {
      const bid = (await x.place(a, id, buy("yes", 60, 50))).order as number;
      await x.place(b, id, buy("no", 40, 20));
      await refused(x.cancel(b, bid), "declined");
      await x.cancel(a, bid);
      expect([await spent(a), (await account(a)).balance]).toEqual([cents(1200), cents(1800)]);
      await refused(x.cancel(a, bid), "not-found");
      const ask = (await x.place(a, id, sell("yes", 90, 15))).order as number;
      expect(await has(a)).toEqual([5, 0]);
      await x.cancel(a, ask);
      expect(await has(a)).toEqual([20, 0]);
    });

    it("is resolved once, by an answer nobody disputes, not before closing", async () => {
      await refused(x.answer(a, id, "yes"), "too-early");
      await refused(x.claim(a, id), "too-early");
      await close();
      await refused(x.settle(a, id), "too-early");
      expect(await x.resolution(id)).toMatchObject({ target: null, answer: null, bond: 20n * DOLLAR });
      await x.answer(a, id, "yes");
      expect(await spent(a)).toBe(20n * DOLLAR);
      await refused(x.answer(b, id, "yes"), "bad-input");
      await refused(x.settle(a, id), "too-early");
      const { answer, bond } = await x.resolution(id);
      expect([answer?.side, answer?.by, bond]).toEqual(["yes", a.address, 40n * DOLLAR]);
      await h.until(answer?.deadline as number);
      await refused(x.answer(b, id, "no"), "too-late");
      // Anyone may, and the bond comes back to the one who answered.
      expect(await x.settle(c, id)).toBe("yes");
      expect([(await x.market(id)).result, await spent(a)]).toEqual(["yes", 0n]);
      await refused(x.settle(a, id), "already-resolved");
      await refused(x.answer(b, id, "no"), "already-resolved");
      await refused(x.place(a, id, buy("yes", 50, 1)), "already-resolved");
    });

    it("lets two of three admins decide after five answers, and the losers pay", async () => {
      await close();
      const [first, second, third] = h.admins as [Signer, Signer, Signer];
      for (const [who, side] of [
        [a, "yes"],
        [b, "no"],
        [c, "yes"],
        [b, "no"],
        [a, "yes"],
      ] as const) {
        await refused(x.vote(first, id, "no"), "too-early");
        await x.answer(who, id, side);
      }
      expect((await x.resolution(id)).bond).toBe(0n);
      await refused(x.answer(b, id, "no"), "too-late");
      await refused(x.vote(a, id, "yes"), "not-admin");
      await x.vote(first, id, "no");
      await x.vote(second, id, "yes");
      expect((await x.resolution(id)).admins.map((z) => z.vote)).toEqual(["no", "yes", null]);
      expect((await x.market(id)).result).toBeNull();
      await x.vote(third, id, "no");
      expect((await x.market(id)).result).toBe("no");
      // Of $620 in all, $420 were on YES.
      expect([await spent(a), await spent(b), await spent(c)]).toEqual(
        [340, -420, 80].map((n) => BigInt(n) * DOLLAR),
      );
    });

    it("keeps a price market for the oracles first", async () => {
      const target = { asset: "BTC", price: 100_000n * DOLLAR };
      const market = {
        question: "Will BTC rise?",
        rules: "r".repeat(20),
        source: "oracles",
        closesAt,
        target,
      };
      id = await x.open(a, market);
      expect(await x.market(id)).toMatchObject({ creator: a.address, closesAt });
      expect(await x.resolution(id)).toMatchObject({ target, answer: null, peopleFrom: closesAt + 86_400 });
      await refused(x.settle(a, id), "too-early");
      await close();
      await refused(x.answer(a, id, "yes"), "too-early");
      // There are no oracles here.
      await h.until(closesAt + 300);
      await refused(x.settle(a, id), "no-price");
    });

    it("cancels the claimant's own leftover orders, then pays winners once", async () => {
      await x.place(a, id, buy("yes", 50, 100));
      await x.place(b, id, buy("no", 50, 100));
      await x.place(a, id, sell("yes", 90, 40));
      await x.place(a, id, buy("no", 10, 20));
      const theirs = (await x.place(b, id, sell("no", 90, 30))).order as number;
      await close();
      await resolve("yes");
      expect([await x.claim(a, id), await x.claim(a, id)]).toEqual([100n * DOLLAR, 0n]);
      expect(await account(a)).toMatchObject({ balance: 102n * DOLLAR, orders: [] });
      // Nobody else's order is touched, but once settled anyone may hand its money back.
      expect((await account(b)).orders).toHaveLength(1);
      await x.cancel(a, theirs);
      expect([await x.claim(b, id), await has(b)]).toEqual([0n, [0, 0]]);
    });

    it("refuses bad input and unknown things", async () => {
      for (const bad of [{ question: "short" }, { rules: "too short" }, { source: "abc" }]) {
        const market = { question: "Will it rain?", rules: "r".repeat(20), source: "a.example", closesAt };
        await refused(x.open(a, { ...market, ...bad }), "bad-input");
      }
      for (const at of [h.now(), h.now() + 367 * 86_400]) {
        closesAt = at;
        await refused(open(), "bad-input");
      }
      for (const [price, qty] of [
        [0, 1],
        [100, 1],
        [50.5, 1],
        [50, 0],
        [50, 1.5],
        [50, 1_000_001],
      ] as const) {
        await refused(x.place(a, id, buy("yes", price, qty)), "bad-input");
      }
      await refused(x.place(a, id, sell("yes", 50, 1)), "not-enough-tickets");
      await refused(x.place(a, id, buy("yes", 99, 2000)), "not-enough-money");
      // Each call starts when its refusal is awaited: over a network a later one could fail unheard.
      for (const call of [
        () => x.market(99),
        () => x.book(99, "yes"),
        () => x.trades(99),
        () => x.place(a, 99, buy("yes", 5, 1)),
      ]) {
        await refused(call(), "not-found");
      }
    });

    it("says declined when the signer will not sign", async () => {
      const no: Signer = { address: a.address, sign: () => Promise.reject(new Error("no")) };
      await refused(x.place(no, id, buy("yes", 50, 1)), "declined");
      expect(await spent(a)).toBe(0n);
    });

    it("meets ten orders at most, and gives back what would meet more", async () => {
      for (let i = 0; i < 11; i++) await x.place(a, id, buy("yes", 50, 1));
      expect(await x.place(b, id, buy("no", 50, 12))).toEqual({ order: null, unfilled: 2 });
      // Paid for 12, bought 10, and the money for 2 is in the balance.
      expect([await spent(b), await has(b), await pairs()]).toEqual([cents(500), [0, 10], 10]);
      // Nothing is left to meet after the last one: the rest waits.
      const { order, unfilled } = await x.place(b, id, buy("no", 50, 3));
      expect([order !== null, unfilled, await has(b)]).toEqual([true, 0, [0, 11]]);
      expect((await account(b)).orders).toEqual([{ id: order, marketId: id, ...buy("no", 50, 2) }]);
    });

    it("gives back the tickets a sale could not sell", async () => {
      await x.place(a, id, buy("yes", 50, 11));
      await x.place(b, id, buy("no", 50, 11));
      for (let i = 0; i < 11; i++) await x.place(c, id, buy("no", 60, 1));
      expect(await x.place(b, id, sell("no", 55, 11))).toEqual({ order: null, unfilled: 1 });
      expect([await has(b), await has(c), (await account(b)).orders]).toEqual([[0, 1], [0, 10], []]);
    });

    it("holds fifty orders per price, and fifty per person in a market", async () => {
      for (let i = 0; i < 50; i++) await x.place(a, id, buy("yes", 50, 1));
      await refused(x.place(b, id, buy("yes", 50, 1)), "price-full");
      await refused(x.place(a, id, buy("yes", 49, 1)), "too-many-orders");
      await x.place(b, id, buy("yes", 49, 1));
    });

    it.each([1, 2, 3])("keeps every dollar through random operations, seed %i", async (seed) => {
      let state = seed * 2654435761;
      const below = (n: number) => {
        state = (Math.imul(state, 48271) + 1) >>> 0;
        return Math.floor((state / 2 ** 32) * n);
      };
      const people = [a, b, c, await h.person()];
      let done = 0;

      const check = async () => {
        const [market, accounts] = await Promise.all([
          x.market(id),
          Promise.all(people.map((who) => x.account(who.address, id))),
        ]);
        let money = 0n;
        const tickets = { yes: 0, no: 0 };
        for (const { wallet, balance, orders, positions } of accounts) {
          money += wallet + balance;
          for (const o of orders) {
            if (o.action === "buy") money += cents(o.price * o.qty);
            else tickets[o.side] += o.qty;
          }
          for (const p of positions) {
            tickets.yes += p.yes;
            tickets.no += p.no;
          }
        }
        const owed = market.result ? tickets[market.result] : market.pairs;
        if (!market.result) expect([tickets.yes, tickets.no]).toEqual([market.pairs, market.pairs]);
        expect(money + BigInt(owed) * DOLLAR).toBe(START * BigInt(people.length));
      };

      for (let step = 0; step < 200; step++) {
        if (step === 120) await close();
        if (step === 160) await resolve(below(2) ? "yes" : "no");
        const who = people[below(people.length)] as Signer;
        const side: Side = below(2) ? "yes" : "no";
        const qty = 1 + below(40);
        const resting = (await x.account(who.address, id)).orders[0];
        const operation = [
          () => x.place(who, id, buy(side, 35 + below(31), qty)),
          () => x.place(who, id, sell(side, 35 + below(31), qty)),
          () => (resting ? x.cancel(who, resting.id) : Promise.reject()),
          () => x.merge(who, id, 1 + below(5)),
          () => x.claim(who, id),
          () => x.withdraw(who, who.address),
        ][below(6)] as () => Promise<unknown>;
        await operation().then(
          () => done++,
          () => {},
        );
        await check();
      }
      // The run is worthless if most operations are refused.
      expect(done).toBeGreaterThan(70);
    });
  });
}

describeExchange("memory exchange", async () => {
  let at = 1_000_000;
  let people = 0;
  const signer = (address: string): Signer => ({ address, sign: async (xdr) => xdr });
  const exchange = memoryExchange({ admins: ["GONE", "GTWO", "GTHREE"], now: () => at });
  return {
    exchange,
    admins: ["GONE", "GTWO", "GTHREE"].map(signer),
    async person() {
      const who = signer(`GPERSON${++people}`);
      exchange.mint(who.address, START);
      return who;
    },
    now: () => at,
    until: async (to) => {
      at = Math.max(at, to);
    },
  };
});
