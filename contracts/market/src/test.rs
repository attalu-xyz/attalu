extern crate std;
use crate::*;
use soroban_sdk::{
    IntoVal,
    testutils::{Address as _, EnvTestConfig, Ledger, MockAuth, MockAuthInvoke, storage::Persistent},
};
use std::{collections::BTreeMap, format, println, vec, vec::Vec as V};

const YES: Side = Side::Yes;
const NO: Side = Side::No;
const RICH: i128 = 1_000_000_000 * ONE;

struct T {
    env: Env,
    c: ContractClient<'static>,
    usdc: token::Client<'static>,
    p: V<Address>,
    admin: Address,
    id: u32,
}
/// One market that opens in ten days, and `n` people with money.
fn setup(n: usize) -> T {
    setup_with(n, None)
}
fn setup_with(n: usize, wasm: Option<&[u8]>) -> T {
    let mut env = Env::default();
    env.set_config(EnvTestConfig { capture_snapshot_at_drop: false });
    env.mock_all_auths();
    env.ledger().set_timestamp(1_000_000);
    let asset = env.register_stellar_asset_contract_v2(Address::generate(&env)).address();
    let admin = Address::generate(&env);
    let args = (asset.clone(), admin.clone());
    let at = match wasm {
        Some(w) => env.register(w, args),
        None => env.register(Contract, args),
    };
    let p: V<Address> = (0..n).map(|_| Address::generate(&env)).collect();
    for a in &p {
        token::StellarAssetClient::new(&env, &asset).mint(a, &RICH);
    }
    let mut t =
        T { c: ContractClient::new(&env, &at), usdc: token::Client::new(&env, &asset), env, p, admin, id: 0 };
    t.id = t.open();
    t
}
impl T {
    fn now(&self) -> u64 {
        self.env.ledger().timestamp()
    }
    /// Time never runs backwards on a ledger.
    fn until(&self, at: u64) {
        self.env.ledger().set_timestamp(at.max(self.now()));
    }
    fn text(&self, s: &str) -> String {
        String::from_str(&self.env, s)
    }
    fn open(&self) -> u32 {
        let (q, s) = (self.text("Will it rain?"), self.text("weather.example"));
        let rules = self.text("YES if the station reports any rain.");
        self.c.open(&self.p[0], &q, &rules, &s, &(self.now() + 10 * DAY))
    }
    fn bid(&self, who: usize, side: Side, price: u32, qty: i128) -> u32 {
        self.c.bid(&self.p[who], &self.id, &side, &price, &qty, &false).order
    }
    /// Sells tickets of `side` at `price` or better.
    fn sell(&self, who: usize, side: Side, price: u32, qty: i128) -> u32 {
        self.c.bid(&self.p[who], &self.id, &side.other(), &(100 - price), &qty, &true).order
    }
    fn has(&self, who: usize) -> (i128, i128) {
        let t = self.c.holdings(&self.p[who], &self.id).0;
        (t.yes, t.no)
    }
    fn cash(&self, who: usize) -> i128 {
        self.c.holdings(&self.p[who], &self.id).1
    }
    /// What a person has spent from the wallet, less what is held for them here.
    fn spent(&self, who: usize) -> i128 {
        RICH - self.usdc.balance(&self.p[who]) - self.cash(who)
    }
    fn pairs(&self) -> i128 {
        self.c.get_market(&self.id).pairs
    }
    fn claim(&self, who: usize) -> i128 {
        self.c.claim(&self.p[who], &self.id)
    }
    fn to_opening(&self) {
        self.until(self.c.get_market(&self.id).opens);
    }
    fn finish(&self, result: Side) {
        self.to_opening();
        self.c.resolve(&self.id, &result);
    }
    fn mine(&self, who: usize) -> V<(u32, i128)> {
        self.c.orders(&self.p[who], &self.id).iter().map(|(no, o)| (no, o.qty)).collect()
    }
    /// The bids for a side as (price, cash, tickets).
    fn rows(&self, side: Side) -> V<(u32, i128, i128)> {
        let (yes, no) = self.c.book(&self.id);
        if side == YES { yes } else { no }.iter().map(|r| (r.price, r.cash, r.tickets)).collect()
    }
    /// What the contract holds that belongs to nobody any more.
    fn left(&self) -> i128 {
        self.usdc.balance(&self.c.address) - (0..self.p.len()).map(|i| self.cash(i)).sum::<i128>()
    }
}
/// The contract error a call fails with.
macro_rules! fails {
    ($call:expr, $e:expr) => {
        match $call {
            Err(Ok(e)) => assert_eq!(e, $e.into()),
            _ => panic!("expected {:?}", $e),
        }
    };
}
const fn cents(n: i128) -> i128 {
    n * CENT
}

#[test]
fn cash_meets_cash_and_mints() {
    let t = setup(3);
    let a = t.bid(0, YES, 60, 100);
    assert_eq!((a, t.pairs(), t.spent(0)), (1, 0, cents(6000)));
    // Bids 45, pays 40, and gets the difference back.
    assert_eq!(t.bid(1, NO, 45, 30), 0);
    assert_eq!((t.has(0), t.has(1), t.pairs()), ((30, 0), (0, 30), 30));
    assert_eq!((t.spent(0), t.spent(1)), (cents(6000), cents(1200)));
    assert_eq!(t.cash(1), cents(150));
    assert_eq!(t.c.get_order(&a).unwrap().qty, 70);
    // The rest of a larger bid waits at its own price.
    let b = t.bid(2, NO, 40, 100);
    assert_eq!((t.has(2), t.c.get_order(&b).unwrap().qty), ((0, 70), 30));
    assert!(t.c.get_order(&a).is_none() && t.mine(0).is_empty());
    assert_eq!((t.rows(YES), t.rows(NO), t.mine(2)), (vec![], vec![(40, 30, 0)], vec![(b, 30)]));
    let m = t.c.get_market(&t.id);
    assert_eq!((m.yes_cash, m.no_cash, m.pairs), (0, 1 << 40, 100));
    assert_eq!(t.usdc.balance(&t.c.address), 100 * ONE + t.cash(1) + cents(1200));
}

#[test]
fn best_price_then_oldest_first() {
    let t = setup(5);
    t.bid(0, YES, 50, 10);
    t.bid(1, YES, 55, 10);
    t.bid(2, YES, 55, 10);
    t.bid(3, YES, 52, 10);
    assert_eq!(t.bid(4, NO, 48, 25), 0);
    assert_eq!([0, 1, 2, 3].map(|i| t.has(i).0), [0, 10, 10, 5]);
    assert_eq!(t.spent(4), cents(20 * 45 + 5 * 48));
}

#[test]
fn cash_meets_ticket_and_moves_it() {
    let t = setup(4);
    t.bid(0, YES, 60, 50);
    t.bid(1, NO, 40, 50);
    // A resting seller, then a cash buyer who offers more than asked.
    t.sell(0, YES, 70, 20);
    assert_eq!(t.has(0), (30, 0));
    t.bid(2, YES, 75, 20);
    assert_eq!((t.has(2), t.spent(2)), ((20, 0), cents(1400)));
    assert_eq!((t.cash(0), t.pairs()), (cents(1400), 50));
    // A resting buyer, then a seller who asked less than offered.
    t.bid(3, NO, 35, 10);
    t.sell(1, NO, 30, 10);
    assert_eq!((t.has(3), t.cash(1), t.pairs()), ((0, 10), cents(350), 50));
}

#[test]
fn ticket_meets_ticket_and_burns() {
    let t = setup(2);
    t.bid(0, YES, 60, 50);
    t.bid(1, NO, 40, 50);
    t.sell(0, YES, 70, 20);
    t.sell(1, NO, 25, 20);
    assert_eq!((t.has(0), t.has(1), t.pairs()), ((30, 0), (0, 30), 30));
    // The resting order gets its price, the new one the rest of the dollar.
    assert_eq!((t.cash(0), t.cash(1)), (cents(1400), cents(600)));
    assert_eq!(t.left(), 30 * ONE);
}

#[test]
fn trading_with_yourself_changes_nothing() {
    let t = setup(1);
    t.bid(0, YES, 60, 10);
    t.bid(0, NO, 40, 10);
    assert_eq!((t.has(0), t.spent(0)), ((10, 10), 10 * ONE));
    t.sell(0, YES, 60, 10);
    t.sell(0, NO, 40, 10);
    assert_eq!((t.has(0), t.spent(0), t.pairs()), ((0, 0), 0, 0));
}

#[test]
fn cancel_gives_back_what_the_order_holds() {
    let t = setup(3);
    let a = t.bid(0, YES, 60, 50);
    t.bid(1, NO, 40, 20);
    t.c.cancel(&a);
    assert_eq!((t.spent(0), t.cash(0)), (cents(1200), cents(1800)));
    fails!(t.c.try_cancel(&a), Error::NoSuchOrder);
    let s = t.sell(0, YES, 90, 15);
    assert_eq!(t.has(0), (5, 0));
    // One from the middle of a level leaves the others in order.
    let (x, y, z) = (t.bid(2, NO, 5, 1), t.bid(2, NO, 5, 2), t.bid(2, NO, 5, 3));
    t.c.cancel(&y);
    assert_eq!((t.mine(2), t.rows(NO)), (vec![(x, 1), (z, 3)], vec![(10, 0, 15), (5, 4, 0)]));
    t.c.cancel(&s);
    assert_eq!(t.has(0), (20, 0));
}

#[test]
fn only_the_owner_cancels_before_the_end() {
    let t = setup(2);
    let a = t.bid(0, YES, 60, 50);
    t.env.set_auths(&[]);
    assert!(t.c.try_cancel(&a).is_err());
    t.env.mock_all_auths();
    t.finish(NO);
    t.env.set_auths(&[]);
    t.c.cancel(&a);
    assert_eq!(t.cash(0), cents(3000));
}

#[test]
fn every_payment_needs_its_owner() {
    let t = setup(2);
    t.bid(0, YES, 60, 50);
    t.bid(1, NO, 40, 50);
    t.c.deposit(&t.p[0], &t.p[0], &ONE);
    t.to_opening();
    t.env.set_auths(&[]);
    let (a, id) = (&t.p[0], &t.id);
    assert!(t.c.try_bid(a, id, &NO, &10, &1, &false).is_err());
    assert!(t.c.try_bid(a, id, &NO, &10, &1, &true).is_err());
    assert!(t.c.try_merge(a, id, &1).is_err());
    assert!(t.c.try_withdraw(a, a).is_err());
    assert!(t.c.try_deposit(a, &t.p[1], &1).is_err());
}

#[test]
fn merge_deposit_and_withdraw() {
    let t = setup(2);
    t.bid(0, YES, 60, 10);
    t.bid(0, NO, 40, 10);
    fails!(t.c.try_merge(&t.p[0], &t.id, &11), Error::NotEnough);
    fails!(t.c.try_merge(&t.p[0], &t.id, &0), Error::BadInput);
    fails!(t.c.try_merge(&t.p[0], &t.id, &-1), Error::BadInput);
    fails!(t.c.try_merge(&t.p[0], &t.id, &i128::MAX), Error::NotEnough);
    t.c.merge(&t.p[0], &t.id, &4);
    assert_eq!((t.has(0), t.cash(0), t.pairs()), ((6, 6), 4 * ONE, 6));
    // Money held here pays first, then the wallet.
    t.c.deposit(&t.p[0], &t.p[1], &cents(30));
    fails!(t.c.try_deposit(&t.p[0], &t.p[1], &0), Error::BadInput);
    fails!(t.c.try_deposit(&t.p[0], &t.p[1], &-5), Error::BadInput);
    t.bid(1, YES, 50, 1);
    assert_eq!((t.cash(1), t.usdc.balance(&t.p[1])), (0, RICH - cents(20)));
    assert_eq!((t.c.withdraw(&t.p[0], &t.p[0]), t.c.withdraw(&t.p[0], &t.p[0]), t.c.withdraw(&t.p[1], &t.p[1])), (4 * ONE, 0, 0));
    assert_eq!(t.usdc.balance(&t.p[0]), RICH - 6 * ONE - cents(30));
    // To somebody else, and only what is theirs.
    t.c.merge(&t.p[0], &t.id, &2);
    // Not to this contract, where the money would belong to nobody.
    fails!(t.c.try_withdraw(&t.p[0], &t.c.address), Error::BadInput);
    fails!(t.c.try_deposit(&t.p[0], &t.c.address, &ONE), Error::BadInput);
    let before = t.usdc.balance(&t.p[1]);
    assert_eq!((t.c.withdraw(&t.p[0], &t.p[1]), t.cash(0)), (2 * ONE, 0));
    assert_eq!(t.usdc.balance(&t.p[1]), before + 2 * ONE);
}

#[test]
fn bad_input_is_refused() {
    let t = setup(1);
    let (q, r, s) = (t.text("Will it rain?"), t.text(&"r".repeat(2000)), t.text("weather.example"));
    let open = |q: &String, r: &String, s: &String, at: u64| {
        fails!(t.c.try_open(&t.p[0], q, r, s, &at), Error::BadInput)
    };
    let at = t.now() + 1;
    open(&t.text("short"), &r, &s, at);
    open(&t.text(&"x".repeat(201)), &r, &s, at);
    for rules in ["", "YES if I say so.", &"r".repeat(2001)] {
        open(&q, &t.text(rules), &s, at);
    }
    open(&q, &r, &t.text("abc"), at);
    open(&q, &r, &s, at - 1);
    open(&q, &r, &s, at + 366 * DAY);
    assert_eq!(t.c.open(&t.p[0], &q, &r, &s, &at), 2);
    assert_eq!(t.c.get_rules(&2), r);
    fails!(t.c.try_get_rules(&3), Error::NoSuchMarket);
    for (price, qty) in [(0, 1), (100, 1), (u32::MAX, 1), (50, 0), (50, -1), (50, 1_000_001), (50, i128::MAX)] {
        fails!(t.c.try_bid(&t.p[0], &t.id, &YES, &price, &qty, &false), Error::BadInput);
    }
    fails!(t.c.try_bid(&t.p[0], &t.id, &YES, &50, &1, &true), Error::NotEnough);
    fails!(t.c.try_bid(&t.p[0], &9, &YES, &50, &1, &false), Error::NoSuchMarket);
    fails!(t.c.try_get_market(&9), Error::NoSuchMarket);
    fails!(t.c.try_merge(&t.p[0], &0, &1), Error::NoSuchMarket);
    fails!(t.c.try_resolve(&0, &YES), Error::NoSuchMarket);
    fails!(t.c.try_book(&0), Error::NoSuchMarket);
    fails!(t.c.try_claim(&t.p[0], &0), Error::NoSuchMarket);
}

#[test]
fn a_bid_meets_ten_orders_and_gives_back_the_rest() {
    let t = setup(4);
    t.bid(0, YES, 50, 1000);
    // Eleven tiny orders in front of a large one cost their owner $5.61, all of it refundable.
    for _ in 0..11 {
        t.bid(1, YES, 51, 1);
    }
    let bid = |who: usize, side: Side, price: u32, qty: i128, by_ticket: bool| {
        t.c.bid(&t.p[who], &t.id, &side, &price, &qty, &by_ticket)
    };
    // The rest would still cross the book, so it neither waits nor is bought.
    assert_eq!(bid(2, NO, 50, 100, false), Placed { order: 0, unfilled: 90 });
    assert_eq!((t.has(2), t.spent(2), t.cash(2)), ((0, 10), cents(10 * 49), cents(90 * 50 + 10)));
    assert_eq!(t.rows(YES), [(51, 1, 0), (50, 1000, 0)]);
    assert_eq!(bid(2, NO, 50, 100, false), Placed { order: 0, unfilled: 0 });
    assert_eq!((t.has(2), t.rows(YES)), ((0, 110), vec![(50, 901, 0)]));
    // A sale gets its tickets back.
    for _ in 0..11 {
        t.bid(1, YES, 60, 1);
    }
    assert_eq!(bid(0, NO, 40, 20, true), Placed { order: 0, unfilled: 10 });
    assert_eq!((t.has(0), t.cash(0)), ((89, 0), cents(10 * 60)));
    // What no longer crosses after the tenth waits as before.
    for _ in 0..10 {
        t.bid(1, YES, 61, 1);
    }
    let rest = bid(3, NO, 39, 15, false);
    assert_eq!((rest.unfilled, t.has(3), t.mine(3)), (0, (0, 10), vec![(rest.order, 5)]));
}

#[test]
fn a_price_holds_fifty_orders() {
    let t = setup(2);
    for _ in 0..50 {
        t.bid(0, YES, 50, 1);
    }
    fails!(t.c.try_bid(&t.p[1], &t.id, &YES, &50, &1, &false), Error::LevelFull);
    // So does one person, at all prices together, or a fill could not afford the list.
    fails!(t.c.try_bid(&t.p[0], &t.id, &YES, &49, &1, &false), Error::TooManyOrders);
    t.bid(1, YES, 49, 1);
}

#[test]
fn only_the_admin_resolves_once_and_in_time() {
    let t = setup(2);
    t.bid(0, YES, 60, 10);
    t.bid(1, NO, 40, 10);
    assert_eq!(t.c.admin(), t.admin);
    fails!(t.c.try_claim(&t.p[0], &t.id), Error::NotSettled);
    let opens = t.c.get_market(&t.id).opens;
    t.until(opens - 1);
    fails!(t.c.try_resolve(&t.id, &YES), Error::TooEarly);
    t.until(opens);
    // Nobody's signature, then that of somebody else.
    let args = (t.id, YES).into_val(&t.env);
    let invoke = MockAuthInvoke { contract: &t.c.address, fn_name: "resolve", args, sub_invokes: &[] };
    t.env.set_auths(&[]);
    assert!(t.c.try_resolve(&t.id, &YES).is_err());
    t.env.mock_auths(&[MockAuth { address: &t.p[0], invoke: &invoke }]);
    assert!(t.c.try_resolve(&t.id, &YES).is_err());
    assert_eq!(t.c.get_market(&t.id).result, None);
    t.env.mock_auths(&[MockAuth { address: &t.admin, invoke: &invoke }]);
    t.c.resolve(&t.id, &YES);
    t.env.mock_all_auths();
    assert_eq!(t.c.get_market(&t.id).result, Some(0));
    for again in [YES, NO] {
        fails!(t.c.try_resolve(&t.id, &again), Error::Settled);
    }
    fails!(t.c.try_bid(&t.p[1], &t.id, &NO, &50, &1, &false), Error::Settled);
    assert_eq!((t.claim(0), t.claim(1), t.left()), (10 * ONE, 0, 0));
}

#[test]
fn no_new_pairs_after_the_opening() {
    let t = setup(4);
    t.bid(0, YES, 60, 50);
    t.bid(1, NO, 40, 50);
    let early = t.bid(2, NO, 45, 5);
    t.until(t.c.get_market(&t.id).opens - 1);
    t.bid(3, YES, 55, 1);
    assert_eq!(t.pairs(), 51);
    t.to_opening();
    // Cash passes cash by, and both wait.
    let late = t.bid(3, YES, 60, 10);
    assert_eq!((t.pairs(), t.mine(2), t.mine(3)), (51, vec![(early, 4)], vec![(late, 10)]));
    // Tickets still change hands: the seller meets the best cash there is.
    t.sell(0, YES, 50, 3);
    assert_eq!((t.has(3), t.cash(0), t.pairs()), ((4, 0), cents(180), 51));
    t.sell(1, NO, 40, 4);
    assert_eq!((t.has(2), t.cash(1), t.pairs()), ((0, 5), cents(180), 51));
    // And they still burn.
    t.sell(0, YES, 70, 10);
    t.sell(1, NO, 30, 10);
    assert_eq!((t.has(0), t.has(1), t.pairs()), ((37, 0), (0, 36), 41));
    t.finish(NO);
    t.c.cancel(&late);
    (0..4).for_each(|i| { t.claim(i); });
    assert_eq!(t.left(), 0);
}

#[test]
fn late_cash_reaches_the_tickets_behind_cash() {
    let t = setup(5);
    t.bid(0, YES, 50, 30);
    t.bid(1, NO, 50, 30);
    t.to_opening();
    // More cash for NO than a bid may meet, in front of every seller of YES.
    for price in [50, 45, 42, 40] {
        for _ in 0..12 {
            t.bid(2, NO, price, 1);
        }
    }
    let worse = t.sell(0, YES, 60, 5);
    let better = t.sell(0, YES, 55, 5);
    let same = t.sell(1, NO, 90, 1);
    let last = t.c.bid(&t.p[0], &t.id, &NO, &45, &5, &true).order;
    assert_eq!(t.rows(NO), [(50, 12, 0), (45, 12, 10), (42, 12, 0), (40, 12, 5)]);
    // Best price, then oldest: 5 at 55, 2 more at 55, none of the cash.
    assert_eq!(t.bid(3, YES, 60, 7), 0);
    assert_eq!((t.has(3), t.spent(3)), ((7, 0), cents(7 * 55)));
    assert_eq!(t.mine(0), [(worse, 5), (last, 3)]);
    assert!(t.c.get_order(&better).is_none() && t.c.get_order(&same).is_some());
    // The rest of a bid waits when only cash is left.
    let rest = t.bid(3, YES, 60, 10);
    assert_eq!((t.has(3).0, t.mine(3), t.mine(0)), (15, vec![(rest, 2)], vec![]));
    assert_eq!((t.mine(2).len(), t.pairs()), (48, 30));
}

#[test]
fn cash_and_tickets_share_one_queue() {
    let t = setup(4);
    t.bid(0, YES, 50, 30);
    t.bid(1, NO, 50, 30);
    // Three bids for NO at 40, by turns with cash, a YES ticket and cash.
    let first = t.bid(2, NO, 40, 5);
    let second = t.sell(0, YES, 60, 5);
    let third = t.bid(2, NO, 40, 5);
    t.bid(3, YES, 60, 7);
    assert_eq!((t.mine(2), t.mine(0)), (vec![(third, 5)], vec![(second, 3)]));
    t.bid(3, YES, 60, 4);
    assert_eq!((t.mine(2), t.mine(0)), (vec![(third, 4)], vec![]));
    assert!(t.c.get_order(&first).is_none());
}

#[test]
fn claims_pay_once_and_again_for_late_orders() {
    let t = setup(3);
    t.bid(0, YES, 50, 100);
    t.bid(1, NO, 50, 100);
    let sale = t.sell(0, YES, 90, 40);
    t.finish(YES);
    assert_eq!((t.claim(0), t.claim(0), t.claim(1)), (60 * ONE, 0, 0));
    t.c.cancel(&sale);
    assert_eq!((t.claim(0), t.claim(0)), (40 * ONE, 0));
    assert_eq!((t.cash(0), t.left()), (100 * ONE, 0));
}

#[test]
fn merge_still_works_after_the_end() {
    let t = setup(2);
    t.bid(0, YES, 50, 10);
    t.bid(0, NO, 50, 10);
    t.finish(NO);
    t.c.merge(&t.p[0], &t.id, &10);
    assert_eq!((t.claim(0), t.cash(0), t.left()), (0, 10 * ONE, 0));
}

#[test]
fn money_outlives_its_rent() {
    let t = setup(2);
    let a = t.bid(0, YES, 50, 10);
    t.env.as_contract(&t.c.address, || {
        for k in [Key::Order(a), Key::Market(t.id), Key::Level(t.id, YES, 50, false), Key::Mine(t.id, t.p[0].clone())] {
            assert_eq!(t.env.storage().persistent().get_ttl(&k), TTL);
        }
    });
    t.env.ledger().set_sequence_number(t.env.ledger().sequence() + 2 * TTL);
    t.bid(1, NO, 50, 10);
    assert_eq!((t.has(0), t.has(1)), ((10, 0), (0, 10)));
}

struct Rng(u64);
impl Rng {
    fn below(&mut self, n: u64) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0 % n
    }
}

/// The orders as the test follows them by itself, to compare with the contract.
struct Model {
    orders: BTreeMap<u32, Order>,
    /// Bids that met ten orders and gave the rest back.
    gave_back: u32,
}
impl Model {
    /// Tickets and cash that orders hold for person `i`, or for everybody.
    fn held(&self, t: &T, i: Option<usize>) -> (Pair, i128) {
        let (mut p, mut cash) = (Pair::default(), 0);
        for o in self.orders.values().filter(|o| i.is_none_or(|i| o.owner == t.p[i])) {
            if o.by_ticket { *p.of(o.side.other()) += o.qty } else { cash += o.price as i128 * CENT * o.qty }
        }
        (p, cash)
    }
    fn check(&self, t: &T) {
        let (mut all, mut cash) = self.held(t, None);
        for i in 0..t.p.len() {
            let (y, n) = t.has(i);
            all.yes += y;
            all.no += n;
            cash += t.cash(i);
        }
        let m = t.c.get_market(&t.id);
        assert_eq!((all.yes, all.no), (m.pairs, m.pairs));
        assert_eq!(t.usdc.balance(&t.c.address), m.pairs * ONE + cash);
        for i in 0..t.p.len() {
            let ours: V<_> = self.orders.iter().filter(|(_, o)| o.owner == t.p[i]).collect();
            let theirs: V<_> = t.c.orders(&t.p[i], &t.id).iter().collect();
            assert_eq!(theirs.iter().map(|(no, o)| (no, o)).collect::<V<_>>(), ours);
        }
        let mut best = [[0; 2]; 2];
        for side in [YES, NO] {
            let mut rows = BTreeMap::new();
            for o in self.orders.values().filter(|o| o.side == side) {
                let row: &mut (i128, i128) = rows.entry(o.price).or_default();
                if o.by_ticket { row.1 += o.qty } else { row.0 += o.qty }
                let b = &mut best[side as usize][o.by_ticket as usize];
                *b = o.price.max(*b);
            }
            let rows: V<_> = rows.into_iter().rev().map(|(p, (c, k))| (p, c, k)).collect();
            assert_eq!(t.rows(side), rows);
        }
        // Bids that could trade never wait: a dollar is crossed only by cash and cash,
        // and only from the opening on.
        let [[yes, yes_tickets], [no, no_tickets]] = best;
        assert!(yes_tickets + no.max(no_tickets) < 100 && yes + no_tickets < 100);
        assert!(yes + no < 100 || t.now() >= m.opens);
    }
    /// A bid, checked for the bidder and for everyone it met.
    fn bid(&mut self, t: &T, i: usize, side: Side, price: u32, qty: i128, by_ticket: bool) -> bool {
        let worth = |i: usize| (t.has(i), t.cash(i) + t.usdc.balance(&t.p[i]));
        let before: V<_> = (0..t.p.len()).map(worth).collect();
        let Ok(Ok(Placed { order: no, unfilled })) = t.c.try_bid(&t.p[i], &t.id, &side, &price, &qty, &by_ticket)
        else {
            return false;
        };
        // What each person should have gained: (YES, NO, cash).
        let mut gain = vec![(0, 0, 0); t.p.len()];
        let mut add = |i: usize, s: Side, tickets: i128, cash: i128| {
            if s == YES { gain[i].0 += tickets } else { gain[i].1 += tickets }
            gain[i].2 += cash;
        };
        // The model fills by price, then age, on its own. From the opening on cash cannot meet cash.
        let late = t.now() >= t.c.get_market(&t.id).opens;
        let (mut left, mut fills, mut back) = (qty, 0, 0);
        while left > 0 {
            let open = self.orders.iter().filter(|(_, o)| {
                o.side != side && o.price + price >= 100 && (o.by_ticket || by_ticket || !late)
            });
            let Some((&k, _)) = open.max_by_key(|(k, o)| (o.price, u32::MAX - **k)) else { break };
            // Ten orders met, and more would meet it: the rest goes back as if never bid.
            if fills == 10 {
                (back, left) = (left, 0);
                break;
            }
            fills += 1;
            let o = self.orders.get_mut(&k).unwrap();
            let n = o.qty.min(left);
            let (p, m) = (o.price as i128 * CENT, t.p.iter().position(|p| *p == o.owner).unwrap());
            if o.by_ticket { add(m, YES, 0, (ONE - p) * n) } else { add(m, o.side, n, 0) }
            if by_ticket { add(i, side.other(), -n, p * n) } else { add(i, side, n, -(ONE - p) * n) }
            left -= n;
            o.qty -= n;
            if o.qty == 0 {
                self.orders.remove(&k);
            }
        }
        if left > 0 {
            if by_ticket { add(i, side.other(), -left, 0) } else { add(i, YES, 0, -(price as i128) * CENT * left) }
            let owner = t.p[i].clone();
            self.orders.insert(no, Order { owner, market: t.id, side, price, qty: left, by_ticket });
        }
        assert_eq!((no != 0, unfilled), (left > 0, back));
        self.gave_back += (back > 0) as u32;
        for (j, (tickets, cash)) in before.iter().enumerate() {
            let g = gain[j];
            assert_eq!(worth(j), ((tickets.0 + g.0, tickets.1 + g.1), cash + g.2), "person {j}");
        }
        for (k, o) in &self.orders {
            assert_eq!(t.c.get_order(k).unwrap().qty, o.qty);
        }
        true
    }
}

/// Operations that went through, and bids that gave some back.
fn random_run(seed: u64) -> (u32, u32) {
    let people = 5;
    let t = setup(people);
    let mut r = Rng(seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) | 1);
    let mut m = Model { orders: BTreeMap::new(), gave_back: 0 };
    let (mut done, mut most) = (0, i128::MAX);
    for step in 0..220 {
        if step == 120 {
            t.to_opening();
            most = t.pairs();
        }
        let i = r.below(people as u64) as usize;
        let qty = 1 + r.below(60) as i128;
        let ok = match r.below(20) {
            0..=9 => {
                let price = (35 + r.below(31)) as u32;
                m.bid(&t, i, Side::from(r.below(2) as u32), price, qty, r.below(2) == 0)
            }
            // Low bids of one ticket pile up, so that a larger bid meets more than ten orders.
            15..=17 => (0..3).fold(false, |ok, _| {
                let (side, price) = (Side::from(r.below(2) as u32), (35 + r.below(16)) as u32);
                m.bid(&t, i, side, price, 1, false) || ok
            }),
            10 | 11 if !m.orders.is_empty() => {
                let k = *m.orders.keys().nth(r.below(m.orders.len() as u64) as usize).unwrap();
                t.c.cancel(&k);
                m.orders.remove(&k).is_some()
            }
            12 => t.c.try_merge(&t.p[i], &t.id, &qty).is_ok(),
            13 => t.c.try_deposit(&t.p[i], &t.p[r.below(5) as usize], &(qty * 12_345)).is_ok(),
            14 => t.c.withdraw(&t.p[i], &t.p[i]) > 0,
            _ => false,
        };
        done += ok as u32;
        m.check(&t);
        assert!(t.pairs() <= most);
        most = if step < 120 { most } else { t.pairs() };
    }
    let win = Side::from(r.below(2) as u32);
    t.finish(win);
    // What everybody is owed, worked out from what the test saw.
    let owed: V<i128> = (0..people)
        .map(|i| {
            let (y, n) = t.has(i);
            let (mut own, cash) = m.held(&t, Some(i));
            let tickets = if win == YES { y } else { n } + *own.of(win);
            t.usdc.balance(&t.p[i]) + t.cash(i) + cash + tickets * ONE
        })
        .collect();
    // Everybody leaves, in a random order and with repeats. 0 is no order.
    let mut todo: V<(usize, u32)> = (0..people).flat_map(|i| [(i, 0), (i, 0)]).collect();
    todo.extend(m.orders.keys().map(|&k| (0, k)));
    for n in (1..todo.len()).rev() {
        todo.swap(n, r.below(n as u64 + 1) as usize);
    }
    for (i, order) in todo {
        if order > 0 {
            t.c.cancel(&order);
        } else {
            t.claim(i);
            t.c.withdraw(&t.p[i], &t.p[i]);
        }
    }
    for i in 0..people {
        t.claim(i);
        t.c.withdraw(&t.p[i], &t.p[i]);
        assert_eq!(t.usdc.balance(&t.p[i]), owed[i], "seed {seed}: person {i}");
    }
    assert_eq!(t.usdc.balance(&t.c.address), 0, "seed {seed}");
    (done, m.gave_back)
}

/// 160 random markets. After every step the money and the tickets must add up.
#[test]
fn random_markets_always_add_up() {
    let runs: V<(u32, u32)> = std::thread::scope(|s| {
        let jobs: V<_> =
            (0..8u64).map(|j| s.spawn(move || (1..=20).map(|k| random_run(j * 20 + k)).collect::<V<_>>())).collect();
        jobs.into_iter().flat_map(|j| j.join().unwrap()).collect()
    });
    let (done, back) = runs.iter().fold((0, 0), |(a, b), (d, g)| (a + d, b + g));
    println!("{done} operations went through, {back} bids gave some back");
    // The run is worthless if most operations are refused, or the limit is never met.
    assert!(done > 160 * 80 && back > 20);
}

/// The real wasm under the network's limits: `cargo test -p market -- --ignored --nocapture`.
#[test]
#[ignore = "build the wasm first"]
fn costs() {
    let path = format!("{}/../../target/wasm32v1-none/release/market.wasm", env!("CARGO_MANIFEST_DIR"));
    let wasm = std::fs::read(path).unwrap();
    println!("market.wasm {} bytes", wasm.len());
    let show = |t: &T, what: &str| {
        let r = t.env.cost_estimate().resources();
        println!(
            "{what}: {:.1}M cpu, {:.1} MiB, {} reads + {} writes, {} bytes written, {} bytes of events",
            r.instructions as f64 / 1e6,
            r.mem_bytes as f64 / 1048576.,
            r.memory_read_entries + r.disk_read_entries,
            r.write_entries,
            r.write_bytes,
            r.contract_events_size_bytes
        );
    };
    let t = setup_with(12, Some(&wasm));
    show(&t, "open");
    // Ten owners with full lists; their best orders are the first ten to be met.
    for i in 0..10 {
        for k in 0..50 {
            t.bid(i, YES, if k == 0 { 60 + i as u32 } else { 1 + k + i as u32 % 5 }, 1);
        }
    }
    show(&t, "bid that rests, 50th of its owner");
    t.c.cancel(&t.mine(9)[49].0);
    show(&t, "cancel");
    t.bid(10, NO, 40, 11);
    show(&t, "bid with 10 fills at 10 prices, and a rest");
    let (yes, no) = t.c.book(&t.id);
    show(&t, &format!("book of {} prices with 480 orders", yes.len() + no.len()));
    t.c.orders(&t.p[0], &t.id);
    show(&t, "orders of a person with 49");
    // Every entry it reads has to come back from the archive first.
    t.env.ledger().set_sequence_number(t.env.ledger().sequence() + 3 * TTL);
    let placed = t.c.bid(&t.p[11], &t.id, &NO, &99, &11, &false);
    assert_eq!(placed, Placed { order: 0, unfilled: 1 });
    show(&t, "bid with 10 fills once everything is archived, and the rest given back");
    // The largest book there can be: only cash can wait on both sides of every price.
    let t = setup_with(12, Some(&wasm));
    t.to_opening();
    for price in 1..100 {
        t.bid(price as usize / 25, YES, price, 1);
        t.bid(4 + price as usize / 25, NO, price, 1);
    }
    let r = t.c.book(&t.id);
    show(&t, &format!("book of {} prices", r.0.len() + r.1.len()));
    let t = setup_with(2, Some(&wasm));
    t.bid(0, YES, 50, 100);
    t.bid(1, NO, 50, 100);
    t.finish(YES);
    show(&t, "resolve");
    t.claim(0);
    show(&t, "claim");
}
