extern crate std;
use crate::*;
use soroban_sdk::testutils::{Address as _, EnvTestConfig, Ledger, storage::Persistent};
use std::{collections::BTreeMap, format, println, vec, vec::Vec as V};

const YES: Side = Side::Yes;
const NO: Side = Side::No;
const RICH: i128 = 1_000_000_000 * ONE;
const WINDOW: u64 = 3600;

struct T {
    env: Env,
    c: ContractClient<'static>,
    usdc: token::Client<'static>,
    p: V<Address>,
    id: u32,
}
/// One market that opens in ten days, and `n` people with money.
fn setup(n: usize, cap: i128) -> T {
    setup_with(n, cap, None)
}
fn setup_with(n: usize, cap: i128, wasm: Option<&[u8]>) -> T {
    let mut env = Env::default();
    env.set_config(EnvTestConfig { capture_snapshot_at_drop: false });
    env.mock_all_auths();
    env.ledger().set_timestamp(1_000_000);
    let asset = env.register_stellar_asset_contract_v2(Address::generate(&env)).address();
    let at = match wasm {
        Some(w) => env.register(w, (asset.clone(),)),
        None => env.register(Contract, (asset.clone(),)),
    };
    let p: V<Address> = (0..n).map(|_| Address::generate(&env)).collect();
    for a in &p {
        token::StellarAssetClient::new(&env, &asset).mint(a, &RICH);
    }
    let mut t =
        T { c: ContractClient::new(&env, &at), usdc: token::Client::new(&env, &asset), env, p, id: 0 };
    t.id = t.open(cap);
    t
}
impl T {
    fn now(&self) -> u64 {
        self.env.ledger().timestamp()
    }
    fn wait(&self, secs: u64) {
        self.until(self.now() + secs);
    }
    /// Time never runs backwards on a ledger.
    fn until(&self, at: u64) {
        self.env.ledger().set_timestamp(at.max(self.now()));
    }
    fn text(&self, s: &str) -> String {
        String::from_str(&self.env, s)
    }
    fn open(&self, cap: i128) -> u32 {
        let (q, s) = (self.text("Will it rain?"), self.text("weather.example"));
        self.c.open(&self.p[0], &q, &s, &(self.now() + 10 * DAY), &WINDOW, &cap)
    }
    fn bid(&self, who: usize, side: Side, price: u32, qty: i128) -> u32 {
        self.c.bid(&self.p[who], &self.id, &side, &price, &qty, &false)
    }
    /// Sells tickets of `side` at `price` or better.
    fn sell(&self, who: usize, side: Side, price: u32, qty: i128) -> u32 {
        self.c.bid(&self.p[who], &self.id, &side.other(), &(100 - price), &qty, &true)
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
    fn back(&self, who: usize, answer: Side, qty: i128) -> i128 {
        self.c.back(&self.p[who], &self.id, &answer, &qty, &true)
    }
    fn claim(&self, who: usize) -> i128 {
        self.c.claim(&self.p[who], &self.id)
    }
    fn dispute(&self) -> Claim {
        self.c.get_claim(&self.id).unwrap()
    }
    fn to_opening(&self) {
        self.until(self.c.get_market(&self.id).opens);
    }
    /// Waits for the open answer to become final.
    fn finish(&self) -> Side {
        self.until(self.dispute().deadline);
        self.c.settle(&self.id)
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
    let t = setup(3, 1000);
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
    assert!(t.c.get_order(&a).is_none() && t.c.level(&t.id, &YES, &60).is_empty());
    let m = t.c.get_market(&t.id);
    assert_eq!((m.yes_levels, m.no_levels, m.pairs), (0, 1 << 40, 100));
    assert_eq!(t.usdc.balance(&t.c.address), 100 * ONE + t.cash(1) + cents(1200));
}

#[test]
fn best_price_then_oldest_first() {
    let t = setup(5, 1000);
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
    let t = setup(4, 1000);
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
    let t = setup(2, 1000);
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
    let t = setup(1, 1000);
    t.bid(0, YES, 60, 10);
    t.bid(0, NO, 40, 10);
    assert_eq!((t.has(0), t.spent(0)), ((10, 10), 10 * ONE));
    t.sell(0, YES, 60, 10);
    t.sell(0, NO, 40, 10);
    assert_eq!((t.has(0), t.spent(0), t.pairs()), ((0, 0), 0, 0));
}

#[test]
fn cancel_gives_back_what_the_order_holds() {
    let t = setup(3, 1000);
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
    assert_eq!(t.c.level(&t.id, &NO, &5), Vec::from_array(&t.env, [x, z]));
    t.c.cancel(&s);
    assert_eq!(t.has(0), (20, 0));
}

#[test]
fn only_the_owner_cancels_before_the_end() {
    let t = setup(2, 1000);
    let a = t.bid(0, YES, 60, 50);
    t.env.set_auths(&[]);
    assert!(t.c.try_cancel(&a).is_err());
    t.env.mock_all_auths();
    t.to_opening();
    t.back(1, NO, 1000);
    t.finish();
    t.env.set_auths(&[]);
    t.c.cancel(&a);
    assert_eq!(t.cash(0), cents(3000));
}

#[test]
fn every_payment_needs_its_owner() {
    let t = setup(2, 1000);
    t.bid(0, YES, 60, 50);
    t.bid(1, NO, 40, 50);
    t.c.deposit(&t.p[0], &t.p[0], &ONE);
    t.to_opening();
    t.env.set_auths(&[]);
    let (a, id) = (&t.p[0], &t.id);
    assert!(t.c.try_bid(a, id, &NO, &10, &1, &false).is_err());
    assert!(t.c.try_bid(a, id, &NO, &10, &1, &true).is_err());
    assert!(t.c.try_merge(a, id, &1).is_err());
    assert!(t.c.try_back(a, id, &NO, &50, &false).is_err());
    assert!(t.c.try_withdraw(a).is_err());
    assert!(t.c.try_deposit(a, &t.p[1], &1).is_err());
}

#[test]
fn merge_deposit_and_withdraw() {
    let t = setup(2, 1000);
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
    assert_eq!((t.c.withdraw(&t.p[0]), t.c.withdraw(&t.p[0]), t.c.withdraw(&t.p[1])), (4 * ONE, 0, 0));
    assert_eq!(t.usdc.balance(&t.p[0]), RICH - 6 * ONE - cents(30));
}

#[test]
fn bad_input_is_refused() {
    let t = setup(1, 1000);
    let (q, s) = (t.text("Will it rain?"), t.text("weather.example"));
    let open = |q: &String, s: &String, at: u64, w: u64, cap: i128| {
        fails!(t.c.try_open(&t.p[0], q, s, &at, &w, &cap), Error::BadInput)
    };
    let at = t.now() + 1;
    open(&t.text("short"), &s, at, 300, 20);
    open(&t.text(&"x".repeat(201)), &s, at, 300, 20);
    open(&q, &t.text("abc"), at, 300, 20);
    open(&q, &s, at - 1, 300, 20);
    open(&q, &s, at + 366 * DAY, 300, 20);
    open(&q, &s, at, 299, 20);
    open(&q, &s, at, 7 * DAY + 1, 20);
    open(&q, &s, at, 300, 19);
    open(&q, &s, at, 300, 1001);
    assert_eq!(t.c.open(&t.p[0], &q, &s, &at, &300, &20), 2);
    for (price, qty) in [(0, 1), (100, 1), (u32::MAX, 1), (50, 0), (50, -1), (50, 1_000_001), (50, i128::MAX)] {
        fails!(t.c.try_bid(&t.p[0], &t.id, &YES, &price, &qty, &false), Error::BadInput);
    }
    fails!(t.c.try_bid(&t.p[0], &t.id, &YES, &50, &1, &true), Error::NotEnough);
    fails!(t.c.try_bid(&t.p[0], &9, &YES, &50, &1, &false), Error::NoSuchMarket);
    fails!(t.c.try_get_market(&9), Error::NoSuchMarket);
    fails!(t.c.try_merge(&t.p[0], &0, &1), Error::NoSuchMarket);
    fails!(t.c.try_back(&t.p[0], &0, &YES, &1, &true), Error::NoSuchMarket);
    fails!(t.c.try_settle(&0), Error::NoSuchMarket);
    fails!(t.c.try_claim(&t.p[0], &0), Error::NoSuchMarket);
}

#[test]
fn the_cap_stops_new_pairs_only() {
    let t = setup(3, 100);
    t.bid(0, YES, 50, 100);
    t.bid(2, YES, 50, 1);
    fails!(t.c.try_bid(&t.p[1], &t.id, &NO, &50, &101, &false), Error::CapReached);
    t.bid(1, NO, 50, 100);
    assert_eq!(t.pairs(), 100);
    fails!(t.c.try_bid(&t.p[1], &t.id, &NO, &50, &1, &false), Error::CapReached);
    // Stakes go above it; tickets still change hands and burn, but no new pair is made.
    t.to_opening();
    let n = t.back(2, NO, 1000);
    assert_eq!(t.pairs(), 100 + n);
    fails!(t.c.try_bid(&t.p[1], &t.id, &NO, &50, &1, &false), Error::CapReached);
    t.sell(0, YES, 50, 1);
    assert_eq!((t.has(2), t.pairs()), ((1, n), 100 + n));
    t.sell(0, YES, 50, 10);
    t.sell(1, NO, 50, 10);
    assert_eq!(t.pairs(), 90 + n);
}

#[test]
fn a_bid_meets_ten_orders_at_most() {
    let t = setup(2, 1000);
    for _ in 0..11 {
        t.bid(0, YES, 50, 1);
    }
    fails!(t.c.try_bid(&t.p[1], &t.id, &NO, &50, &11, &false), Error::TooManyFills);
    assert_eq!(t.bid(1, NO, 50, 10), 0);
    assert_eq!(t.bid(1, NO, 50, 1), 0);
}

#[test]
fn a_price_holds_fifty_orders() {
    let t = setup(1, 1000);
    for _ in 0..50 {
        t.bid(0, YES, 50, 1);
    }
    fails!(t.c.try_bid(&t.p[0], &t.id, &YES, &50, &1, &false), Error::LevelFull);
    t.bid(0, YES, 49, 1);
}

#[test]
fn first_answer() {
    let t = setup(3, 1000);
    t.bid(0, YES, 60, 900);
    t.bid(1, NO, 40, 900);
    fails!(t.c.try_back(&t.p[0], &t.id, &YES, &1000, &true), Error::TooEarly);
    fails!(t.c.try_settle(&t.id), Error::TooEarly);
    t.to_opening();
    fails!(t.c.try_settle(&t.id), Error::TooEarly);
    fails!(t.c.try_back(&t.p[0], &t.id, &YES, &0, &true), Error::BadInput);
    fails!(t.c.try_back(&t.p[0], &t.id, &YES, &-1, &true), Error::BadInput);
    // Not enough, and own tickets of the wrong side.
    fails!(t.c.try_back(&t.p[0], &t.id, &YES, &1, &true), Error::NotEnough);
    fails!(t.c.try_back(&t.p[0], &t.id, &YES, &900, &false), Error::NotEnough);
    assert!(t.c.get_claim(&t.id).is_none());
    // Staking YES tickets says NO. Only what the round needs is taken.
    let n = t.c.back(&t.p[0], &t.id, &NO, &900, &false);
    assert!(n < 900);
    let d = t.dispute();
    assert_eq!((d.answer, d.round, d.got, d.staked), (NO, 1, 0, Pair { yes: 0, no: n }));
    assert_eq!((t.has(0), t.pairs(), t.c.staked(&t.id, &1, &t.p[0])), ((900 - n, 0), 900, n));
    assert!(d.deadline > t.now() && d.need > 0);
    t.until(d.deadline - 1);
    fails!(t.c.try_settle(&t.id), Error::TooEarly);
    fails!(t.c.try_claim(&t.p[1], &t.id), Error::NotSettled);
    assert_eq!(t.finish(), NO);
    assert_eq!(t.c.get_market(&t.id).result, Some(1));
    // Nobody disagreed, so the stake earns nothing: its tickets were worthless anyway.
    assert_eq!((t.claim(0), t.claim(1), t.left()), (0, 900 * ONE, 0));
}

#[test]
fn a_round_is_filled_by_a_crowd() {
    let t = setup(6, 1000);
    t.to_opening();
    let first = t.back(0, YES, 1000);
    assert_eq!((t.has(0), t.pairs()), ((first, 0), first));
    fails!(t.c.try_back(&t.p[1], &t.id, &YES, &10, &true), Error::WrongAnswer);
    let Claim { need, deadline, .. } = t.dispute();
    assert_eq!(t.back(1, NO, 5), 5);
    assert_eq!(t.back(2, NO, 7), 7);
    assert_eq!(t.back(1, NO, 1), 1);
    // A part of a round moves neither the answer nor the deadline.
    let d = t.dispute();
    assert_eq!((d.answer, d.got, d.deadline), (YES, 13, deadline));
    t.wait(100);
    assert_eq!(t.back(3, NO, i128::MAX), need - 13);
    let d = t.dispute();
    assert_eq!((d.answer, d.round, d.got), (NO, 2, 0));
    assert_eq!((t.c.staked(&t.id, &2, &t.p[1]), t.has(1)), (6, (0, 6)));
    assert_eq!(t.finish(), NO);
    // The loser's stake is shared by stake, and each keeps the winning half as well.
    for (i, n) in [(1, 6), (2, 7), (3, need - 13)] {
        assert_eq!(t.claim(i), n * ONE + n * first * ONE / need);
    }
    assert_eq!(t.claim(0), 0);
    assert!((0..3).contains(&t.left()));
}

#[test]
fn too_late_and_settled() {
    let t = setup(2, 1000);
    t.to_opening();
    t.back(0, YES, 1000);
    t.until(t.dispute().deadline);
    fails!(t.c.try_back(&t.p[1], &t.id, &NO, &1000, &true), Error::TooLate);
    t.c.settle(&t.id);
    fails!(t.c.try_settle(&t.id), Error::Settled);
    fails!(t.c.try_back(&t.p[1], &t.id, &NO, &1000, &true), Error::Settled);
    fails!(t.c.try_bid(&t.p[1], &t.id, &NO, &50, &1, &false), Error::Settled);
}

#[test]
fn an_unfinished_round_is_refunded() {
    let t = setup(4, 1000);
    t.bid(2, YES, 50, 5);
    t.bid(3, NO, 50, 5);
    t.to_opening();
    let first = t.back(0, YES, 1000);
    t.back(1, NO, 3);
    t.c.back(&t.p[2], &t.id, &NO, &5, &false);
    assert_eq!(t.finish(), YES);
    // Minted: a dollar each in, a dollar each out. Own YES tickets: paid as winners.
    assert_eq!((t.claim(1), t.claim(2), t.claim(3)), (3 * ONE, 5 * ONE, 0));
    assert_eq!((t.claim(0), t.left()), (first * ONE, 0));
}

#[test]
fn claims_pay_once_and_again_for_late_orders() {
    let t = setup(3, 1000);
    t.bid(0, YES, 50, 100);
    t.bid(1, NO, 50, 100);
    let sale = t.sell(0, YES, 90, 40);
    t.to_opening();
    t.back(2, YES, 1000);
    t.finish();
    assert_eq!((t.claim(0), t.claim(0), t.claim(1)), (60 * ONE, 0, 0));
    t.c.cancel(&sale);
    assert_eq!((t.claim(0), t.claim(0)), (40 * ONE, 0));
    t.claim(2);
    assert_eq!((t.cash(0), t.left()), (100 * ONE, 0));
}

#[test]
fn merge_still_works_after_the_end() {
    let t = setup(2, 1000);
    t.bid(0, YES, 50, 10);
    t.bid(0, NO, 50, 10);
    t.to_opening();
    t.back(1, NO, 1000);
    t.finish();
    t.c.merge(&t.p[0], &t.id, &10);
    assert_eq!((t.claim(0), t.cash(0)), (0, 10 * ONE));
    t.claim(1);
    assert_eq!(t.left(), 0);
}

/// Two people out-stake each other `rounds` times. Returns what each round took.
fn ladder(t: &T, rounds: u32) -> V<i128> {
    t.to_opening();
    (0..rounds).map(|r| t.back(r as usize % 2, Side::from(r % 2), i128::MAX)).collect()
}

#[test]
fn a_long_ladder_pays_out() {
    for rounds in [2, 3, 12, 13] {
        let t = setup(2, 1000);
        let n = ladder(&t, rounds);
        assert!(n.windows(2).all(|w| w[1] >= w[0]) && n.windows(3).all(|w| w[2] > w[0]));
        let (yes, no): (i128, i128) = (n.iter().step_by(2).sum(), n[1..].iter().step_by(2).sum());
        let d = t.dispute();
        assert_eq!((d.round, d.staked), (rounds, Pair { yes, no }));
        let won = t.finish() as usize;
        let paid = [t.claim(0), t.claim(1)];
        // The winner has the kept halves and all losing stakes; every dollar goes back out.
        let dust = (yes + no) * ONE - paid[won];
        assert!((0..rounds as i128).contains(&dust) && paid[1 - won] == 0);
        assert_eq!(t.left(), dust);
    }
}

/// The owner's rules in one place: each stake is double the last one, for both answers
/// and at any price, and later rounds get more time.
#[test]
fn stakes_and_deadlines_depend_on_the_round_alone() {
    for believed in [None, Some(YES), Some(NO)] {
        let t = setup(3, 1000);
        if let Some(side) = believed {
            // The book holds one side near 90 cents for ten days.
            t.bid(2, side, 88, 10);
            t.bid(2, side.other(), 8, 10);
        }
        t.to_opening();
        for (r, windows) in [1, 1, 1, 2, 2, 3, 3, 3].into_iter().enumerate() {
            let n = t.back(r % 2, Side::from(r as u32 % 2), i128::MAX);
            let d = t.dispute();
            assert_eq!((n, d.need), (20 << r, 40 << r));
            assert_eq!(d.deadline, t.now() + windows * WINDOW);
            t.wait(windows * WINDOW - 1);
        }
    }
}

#[test]
fn the_cap_bounds_the_first_stake() {
    // One person makes all the pairs there can be, before and after the opening.
    let cap = 1000;
    let most = dispute::first(cap);
    let t = setup(3, cap);
    for too_soon in [Error::TooEarly, Error::NotEnough] {
        t.bid(0, YES, 50, cap);
        t.bid(0, NO, 50, cap);
        let more = t.bid(0, YES, 50, 1);
        fails!(t.c.try_bid(&t.p[0], &t.id, &NO, &50, &1, &false), Error::CapReached);
        t.c.cancel(&more);
        // Stakes cannot come first: no pair is minted before the first answer is complete.
        fails!(t.c.try_back(&t.p[0], &t.id, &NO, &(most - 1), &true), too_soon);
        assert_eq!(t.pairs(), cap);
        // All of it comes back at once and for nothing.
        t.c.merge(&t.p[0], &t.id, &cap);
        assert_eq!((t.pairs(), t.spent(0)), (0, 0));
        t.to_opening();
    }
    t.bid(0, YES, 50, cap);
    t.bid(0, NO, 50, cap);
    assert_eq!(t.back(1, YES, i128::MAX), most);
    // From here on the pairs do not matter.
    let need = t.dispute().need;
    t.back(2, NO, 1);
    t.c.merge(&t.p[0], &t.id, &cap);
    assert_eq!(t.dispute().need, need);
}

#[test]
fn money_outlives_its_rent() {
    let t = setup(2, 1000);
    let a = t.bid(0, YES, 50, 10);
    t.env.as_contract(&t.c.address, || {
        for k in [Key::Order(a), Key::Market(t.id), Key::Level(t.id, YES, 50)] {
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

/// Everything the test follows by itself, to compare with the contract.
struct Model {
    orders: BTreeMap<u32, Order>,
    /// (round, person, tickets)
    stakes: V<(u32, usize, i128)>,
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
        if let Some(c) = t.c.get_claim(&t.id) {
            // Stakes for one answer are tickets of the other.
            all.yes += c.staked.no;
            all.no += c.staked.yes;
            *all.of(c.answer) += c.got;
        }
        let m = t.c.get_market(&t.id);
        assert_eq!((all.yes, all.no), (m.pairs, m.pairs));
        assert_eq!(t.usdc.balance(&t.c.address), m.pairs * ONE + cash);
        // The two best bids never add up to a dollar, and the level bits match the orders.
        let top = |l: u128| 127 - l.leading_zeros().min(127);
        assert!(top(m.yes_levels) + top(m.no_levels) < 100);
        let bits = |s| self.orders.values().filter(|o| o.side == s).fold(0u128, |b, o| b | 1 << o.price);
        assert_eq!((m.yes_levels, m.no_levels), (bits(YES), bits(NO)));
    }
    /// A bid, checked for the bidder and for everyone it met.
    fn bid(&mut self, t: &T, i: usize, side: Side, price: u32, qty: i128, by_ticket: bool) -> bool {
        let worth = |i: usize| (t.has(i), t.cash(i) + t.usdc.balance(&t.p[i]));
        let before: V<_> = (0..t.p.len()).map(worth).collect();
        let Ok(Ok(no)) = t.c.try_bid(&t.p[i], &t.id, &side, &price, &qty, &by_ticket) else { return false };
        // What each person should have gained: (YES, NO, cash).
        let mut gain = vec![(0, 0, 0); t.p.len()];
        let mut add = |i: usize, s: Side, tickets: i128, cash: i128| {
            if s == YES { gain[i].0 += tickets } else { gain[i].1 += tickets }
            gain[i].2 += cash;
        };
        // The model fills by price, then age, on its own.
        let mut left = qty;
        while left > 0 {
            let open = self.orders.iter().filter(|(_, o)| o.side != side && o.price + price >= 100);
            let Some((&k, _)) = open.max_by_key(|(k, o)| (o.price, u32::MAX - **k)) else { break };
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
        assert_eq!(no != 0, left > 0);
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

fn random_run(seed: u64) -> (u32, u32) {
    let people = 5;
    let t = setup(people, 1000);
    let mut r = Rng(seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) | 1);
    let mut m = Model { orders: BTreeMap::new(), stakes: V::new() };
    let mut done = 0;
    for step in 0..220 {
        let i = r.below(people as u64) as usize;
        let qty = 1 + r.below(60) as i128;
        let ok = match r.below(20) {
            0..=9 => {
                let price = (35 + r.below(31)) as u32;
                m.bid(&t, i, Side::from(r.below(2) as u32), price, qty, r.below(2) == 0)
            }
            10 | 11 if !m.orders.is_empty() => {
                let k = *m.orders.keys().nth(r.below(m.orders.len() as u64) as usize).unwrap();
                t.c.cancel(&k);
                m.orders.remove(&k).is_some()
            }
            12 => t.c.try_merge(&t.p[i], &t.id, &qty).is_ok(),
            13 => t.c.try_deposit(&t.p[i], &t.p[r.below(5) as usize], &(qty * 12_345)).is_ok(),
            14 => t.c.withdraw(&t.p[i]) > 0,
            15..=18 if step > 110 => {
                if t.c.get_claim(&t.id).is_none() {
                    t.to_opening();
                }
                let round = t.c.get_claim(&t.id).map_or(1, |c| c.round + 1);
                let (a, mint) = (Side::from(r.below(2) as u32), r.below(3) > 0);
                match t.c.try_back(&t.p[i], &t.id, &a, &(qty * 4), &mint) {
                    Ok(Ok(n)) => {
                        m.stakes.push((round, i, n));
                        true
                    }
                    _ => false,
                }
            }
            _ => {
                t.wait(r.below(WINDOW / 4));
                false
            }
        };
        done += ok as u32;
        m.check(&t);
    }
    if t.c.get_claim(&t.id).is_none() {
        t.to_opening();
        m.stakes.push((1, 0, t.back(0, YES, 1000)));
    }
    let rounds = t.dispute().round;
    let win = t.finish();
    // What everybody is owed, worked out from what the test saw.
    let sum = |odd: u32| -> i128 {
        m.stakes.iter().filter(|s| s.0 <= rounds && (rounds - s.0) % 2 == odd).map(|s| s.2).sum()
    };
    let (won, lost) = (sum(0), sum(1));
    let mut owed = V::new();
    for i in 0..people {
        let (y, n) = t.has(i);
        let (mut own, cash) = m.held(&t, Some(i));
        let tickets = if win == YES { y } else { n } + *own.of(win);
        let mut due = t.usdc.balance(&t.p[i]) + t.cash(i) + cash + tickets * ONE;
        let mut parts = 0;
        for &(round, _, n) in m.stakes.iter().filter(|s| s.1 == i) {
            if round > rounds {
                due += n * ONE;
            } else if (rounds - round) % 2 == 0 {
                due += n * lost * ONE / won;
                parts += 1;
            }
        }
        owed.push((due, parts));
    }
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
            t.c.withdraw(&t.p[i]);
        }
    }
    for i in 0..people {
        t.claim(i);
        t.c.withdraw(&t.p[i]);
        let (got, (due, parts)) = (t.usdc.balance(&t.p[i]), owed[i]);
        // The contract rounds once per round, the test once per stake.
        assert!((due..=due + parts).contains(&got), "seed {seed}: person {i} got {got}, owed {due}");
    }
    let dust = t.usdc.balance(&t.c.address);
    assert!((0..=m.stakes.len() as i128).contains(&dust), "seed {seed}: dust {dust}");
    (done, rounds)
}

/// 320 random markets. After every step the money and the tickets must add up.
#[test]
fn random_markets_always_add_up() {
    let runs: V<(u32, u32)> = std::thread::scope(|s| {
        let jobs: V<_> = (0..8u64)
            .map(|j| s.spawn(move || (0..40).map(|k| random_run(1 + j * 40 + k)).collect::<V<_>>()))
            .collect();
        jobs.into_iter().flat_map(|j| j.join().unwrap()).collect()
    });
    let (done, rounds) = runs.iter().fold((0, 0), |a, r| (a.0 + r.0, a.1.max(r.1)));
    println!("{done} operations went through, longest ladder {rounds}");
    // The run is worthless if most operations are refused.
    assert!(done > 320 * 80 && rounds >= 3);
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
    let t = setup_with(12, 1000, Some(&wasm));
    show(&t, "open");
    for i in 0..10 {
        for _ in 0..if i == 9 { 50 } else { 1 } {
            t.bid(i, YES, 60 + i as u32, 1);
        }
    }
    show(&t, "bid that rests as the 50th at its price");
    for o in t.c.level(&t.id, &YES, &69).iter().skip(1) {
        t.c.cancel(&o);
    }
    show(&t, "cancel");
    // Ten owners at ten prices: the dearest bid there is.
    t.bid(10, NO, 40, 11);
    show(&t, "bid with 10 fills at 10 prices, and a rest");
    for rounds in [2, 24] {
        let t = setup_with(2, 1000, Some(&wasm));
        ladder(&t, rounds);
        show(&t, "back");
        t.finish();
        t.claim(1);
        show(&t, &format!("claim after {rounds} rounds"));
    }
}
