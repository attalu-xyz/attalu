extern crate std;
use crate::feeds::{Asset, Package, PriceData, Round};
use crate::*;
use soroban_sdk::{
    I256, U256,
    testutils::{Address as _, Ledger},
    token::StellarAssetClient,
};
use std::vec::Vec as V;

const ONE: i128 = 10_000_000;
const CLOSES: u64 = 2_000_000;
const WINDOW: u64 = 3600;

/// All three oracles in one: what each says at each time, as it would say it.
mod oracles {
    use super::*;
    #[contract]
    pub struct Oracles;
    #[contractimpl]
    impl Oracles {
        pub fn set(env: Env, reflector: Vec<PriceData>, redstone: Vec<Package>, chainlink: Vec<Round>) {
            env.storage().instance().set(&0, &(reflector, redstone, chainlink));
        }
        pub fn reflector(env: Env, prices: Vec<PriceData>) {
            let (_, redstone, chainlink) = all(&env);
            Self::set(env, prices, redstone, chainlink);
        }
        pub fn price(env: Env, asset: Asset, timestamp: u64) -> Option<PriceData> {
            assert!(matches!(asset, Asset::Other(s) if s == Symbol::new(&env, "BTC")));
            let at = timestamp / 300 * 300;
            all(&env).0.iter().find(|p| p.timestamp == at)
        }
        pub fn read_price_history(env: Env, feed_id: String, limit: u32) -> Vec<Package> {
            assert!(feed_id == String::from_str(&env, "BTC") && limit == 10);
            all(&env).1
        }
        pub fn latest_round(env: Env, _data_id: BytesN<32>, decimals: u32) -> Round {
            assert_eq!(decimals, 14);
            all(&env).2.last().unwrap()
        }
        pub fn get_round(env: Env, _data_id: BytesN<32>, round_id: u64, _decimals: u32) -> Round {
            all(&env).2.iter().find(|r| r.round_id == round_id).unwrap()
        }
    }
    fn all(env: &Env) -> (Vec<PriceData>, Vec<Package>, Vec<Round>) {
        env.storage().instance().get(&0).unwrap()
    }
}
use oracles::{Oracles, OraclesClient};

struct T {
    env: Env,
    c: ContractClient<'static>,
    market: market::ContractClient<'static>,
    feeds: OraclesClient<'static>,
    usdc: token::Client<'static>,
    admins: V<Address>,
    p: V<Address>,
}
fn setup() -> T {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(CLOSES - 100_000);
    let token = env.register_stellar_asset_contract_v2(Address::generate(&env)).address();
    let feeds = env.register(Oracles, ());
    let (at, market) = (Address::generate(&env), Address::generate(&env));
    env.register_at(&market, market::Contract, (&token, &at));
    let some = |n| (0..n).map(|_| Address::generate(&env)).collect::<V<_>>();
    let (admins, p) = (some(3), some(3));
    let feed = Feed { redstone: String::from_str(&env, "BTC"), chainlink: BytesN::from_array(&env, &[1; 32]) };
    let config = Config {
        token: token.clone(),
        market: market.clone(),
        admins: Vec::from_slice(&env, &admins),
        window: WINDOW,
        reflector: feeds.clone(),
        redstone: feeds.clone(),
        chainlink: feeds.clone(),
        feeds: Map::from_array(&env, [(Symbol::new(&env, "BTC"), feed)]),
    };
    env.register_at(&at, Contract, (config,));
    for who in &p {
        StellarAssetClient::new(&env, &token).mint(who, &(1000 * ONE));
    }
    T {
        c: ContractClient::new(&env, &at),
        market: market::ContractClient::new(&env, &market),
        feeds: OraclesClient::new(&env, &feeds),
        usdc: token::Client::new(&env, &token),
        env,
        admins,
        p,
    }
}
impl T {
    fn text(&self, s: &str) -> String {
        String::from_str(&self.env, s)
    }
    fn event(&self) -> u32 {
        let (q, r, s) = (self.text("Will it rain?"), self.text("YES if it rains that day."), self.text("a.example"));
        self.market.open(&self.p[0], &q, &r, &s, &CLOSES)
    }
    fn on_price(&self, dollars: i128) -> u32 {
        let (q, r, s) = (self.text("Is it up?"), self.text("YES if the price is up."), self.text("oracles"));
        self.c.open(&self.p[0], &q, &r, &s, &CLOSES, &Symbol::new(&self.env, "BTC"), &(dollars * ONE))
    }
    fn at(&self, time: u64) {
        self.env.ledger().set_timestamp(time);
    }
    /// Prices written shortly before closing, and a very different one after it.
    fn prices(&self, reflector: i128, redstone: i128, chainlink: i128) {
        let e = &self.env;
        let p = |price: i128, timestamp| PriceData { price: price * 10i128.pow(14), timestamp };
        let q = |price: i128, seconds: u64| Package {
            price: U256::from_u128(e, price as u128 * 10u128.pow(8)),
            package_timestamp: seconds * 1000 - 8000,
            write_timestamp: seconds * 1000,
        };
        let r = |price: i128, round_id, timestamp| Round {
            answer: I256::from_i128(e, price * 10i128.pow(14)),
            round_id,
            timestamp,
        };
        let at = CLOSES / 300 * 300;
        self.feeds.set(
            &vec![e, p(reflector, at), p(1, at + 300)],
            &vec![e, q(7, CLOSES - 9000), q(redstone, CLOSES - 7), q(1, CLOSES + 9)],
            &vec![e, r(7, 4, CLOSES - 9000), r(chainlink, 5, CLOSES), r(1, 6, CLOSES + 1), r(1, 7, CLOSES + 40)],
        );
    }
    fn result(&self, id: u32) -> Option<u32> {
        self.market.get_market(&id).result
    }
    /// Dollars of a person, in the wallet and in the market.
    fn worth(&self, n: usize) -> i128 {
        self.usdc.balance(&self.p[n]) + self.market.holdings(&self.p[n], &1).1
    }
}
macro_rules! refused {
    ($call:expr, $error:expr) => {
        assert_eq!($call.err().unwrap().unwrap(), $error.into())
    };
}

#[test]
fn a_price_market_takes_the_mean_of_the_prices_at_closing() {
    // Mean 100,000 exactly: that is enough. Two of the three are below it.
    for (prices, target, side) in [
        ((99_900, 99_950, 100_150), 100_000, Side::Yes),
        ((99_900, 99_950, 100_149), 100_000, Side::No),
        ((99_900, 99_950, 100_150), 100_001, Side::No),
    ] {
        let t = setup();
        let id = t.on_price(target);
        t.prices(prices.0, prices.1, prices.2);
        t.at(CLOSES + SETTLE_AFTER - 1);
        refused!(t.c.try_settle(&id), Error::TooEarly);
        t.at(CLOSES + SETTLE_AFTER);
        assert_eq!(t.c.settle(&id), side);
        assert_eq!(t.result(id), Some(side as u32));
        refused!(t.c.try_settle(&id), Error::Settled);
        refused!(t.c.try_answer(&t.p[0], &id, &Side::Yes), Error::Settled);
    }
}

#[test]
fn without_three_close_prices_people_answer_a_day_later() {
    let t = setup();
    let id = t.on_price(100_000);
    t.at(CLOSES + SETTLE_AFTER);
    // No oracle there at all, one far off, one silent.
    refused!(t.c.try_settle(&id), Error::NoPrice);
    t.prices(100_000, 100_000, 102_001);
    refused!(t.c.try_settle(&id), Error::NoPrice);
    t.prices(100_000, 0, 100_000);
    refused!(t.c.try_settle(&id), Error::NoPrice);
    t.feeds.set(&vec![&t.env], &vec![&t.env], &vec![&t.env]);
    refused!(t.c.try_settle(&id), Error::NoPrice);
    let absurd = |price| vec![&t.env, PriceData { price, timestamp: CLOSES / 300 * 300 }];
    for price in [i128::MAX, i128::MAX / 100] {
        t.prices(100_000, 100_000, 100_000);
        t.feeds.reflector(&absurd(price));
        refused!(t.c.try_settle(&id), Error::NoPrice);
    }
    t.at(CLOSES + DAY - 1);
    refused!(t.c.try_answer(&t.p[0], &id, &Side::No), Error::TooEarly);
    t.at(CLOSES + DAY);
    t.c.answer(&t.p[0], &id, &Side::No);
    t.at(CLOSES + DAY + WINDOW);
    assert_eq!(t.c.settle(&id), Side::No);
}

#[test]
fn an_old_price_does_not_count() {
    let t = setup();
    let id = t.on_price(5);
    t.prices(7, 7, 7);
    t.at(CLOSES + SETTLE_AFTER);
    let (e, old) = (&t.env, CLOSES - DAY - 3601);
    let package = |s: u64| {
        vec![
            e,
            Package {
                price: U256::from_u128(e, 700_000_000),
                package_timestamp: s * 1000,
                write_timestamp: s * 1000,
            },
        ]
    };
    let round = |timestamp| vec![e, Round { answer: I256::from_i128(e, 7 * 10i128.pow(14)), round_id: 0, timestamp }];
    let p = vec![e, PriceData { price: 7 * 10i128.pow(14), timestamp: CLOSES / 300 * 300 }];
    t.feeds.set(&p, &package(old), &round(CLOSES));
    refused!(t.c.try_settle(&id), Error::NoPrice);
    t.feeds.set(&p, &package(CLOSES), &round(old));
    refused!(t.c.try_settle(&id), Error::NoPrice);
    // Chainlink's first round is already after the closing time.
    t.feeds.set(&p, &package(CLOSES), &round(CLOSES + 1));
    refused!(t.c.try_settle(&id), Error::NoPrice);
    t.feeds.set(&p, &package(old + 1), &round(old + 1));
    assert_eq!(t.c.settle(&id), Side::Yes);
}

#[test]
fn an_answer_nobody_disputes_stands_and_gives_the_bond_back() {
    let t = setup();
    let id = t.event();
    refused!(t.c.try_answer(&t.p[1], &id, &Side::Yes), Error::TooEarly);
    t.at(CLOSES);
    refused!(t.c.try_settle(&id), Error::TooEarly);
    assert_eq!(t.c.get(&id).2, BOND);
    t.c.answer(&t.p[1], &id, &Side::Yes);
    assert_eq!(t.worth(1), 1000 * ONE - BOND);
    assert_eq!(t.c.get(&id).2, 2 * BOND);
    refused!(t.c.try_answer(&t.p[2], &id, &Side::Yes), Error::BadInput);
    refused!(t.c.try_vote(&t.admins[0], &id, &Side::No), Error::TooEarly);
    t.at(CLOSES + WINDOW - 1);
    refused!(t.c.try_settle(&id), Error::TooEarly);
    t.at(CLOSES + WINDOW);
    refused!(t.c.try_answer(&t.p[2], &id, &Side::No), Error::TooLate);
    assert_eq!(t.c.settle(&id), Side::Yes);
    assert_eq!((t.result(id), t.worth(1)), (Some(0), 1000 * ONE));
    assert_eq!(t.usdc.balance(&t.c.address), 0);
}

#[test]
fn each_dispute_costs_twice_as_much_and_the_loser_pays() {
    let t = setup();
    let id = t.event();
    t.at(CLOSES);
    t.c.answer(&t.p[0], &id, &Side::Yes);
    t.c.answer(&t.p[1], &id, &Side::No);
    // A new answer starts a new window.
    t.at(CLOSES + WINDOW - 1);
    t.c.answer(&t.p[2], &id, &Side::Yes);
    t.at(CLOSES + 2 * WINDOW - 2);
    refused!(t.c.try_settle(&id), Error::TooEarly);
    t.at(CLOSES + 2 * WINDOW - 1);
    t.c.settle(&id);
    // $20 and $80 share the $40.
    assert_eq!([0, 1, 2].map(|n| t.worth(n)), [1008 * ONE, 960 * ONE, 1032 * ONE]);
}

#[test]
fn after_five_answers_two_of_three_admins_decide() {
    for (votes, side) in [([0, 0], Side::Yes), ([1, 1], Side::No)] {
        let t = setup();
        let id = t.event();
        t.at(CLOSES);
        for round in 0..ROUNDS {
            let yes = round % 2 == 0;
            t.c.answer(&t.p[if yes { 0 } else { 1 }], &id, &if yes { Side::Yes } else { Side::No });
        }
        assert_eq!([t.worth(0), t.worth(1)], [(1000 - 420) * ONE, (1000 - 200) * ONE]);
        assert_eq!(t.c.get(&id).2, 0);
        refused!(t.c.try_answer(&t.p[1], &id, &Side::No), Error::TooLate);
        t.at(CLOSES + 99 * WINDOW);
        refused!(t.c.try_settle(&id), Error::TooEarly);

        refused!(t.c.try_vote(&t.p[0], &id, &Side::Yes), Error::NotAdmin);
        let vote = |n: usize, v: u32| t.c.vote(&t.admins[n], &id, &if v == 0 { Side::Yes } else { Side::No });
        // One admin is never enough, not even twice, and may have a second thought.
        vote(0, 1 - votes[0]);
        vote(0, votes[0]);
        vote(0, votes[0]);
        assert_eq!(t.result(id), None);
        vote(1, 1 - votes[0]);
        assert_eq!(t.result(id), None);
        vote(2, votes[1]);
        assert_eq!(t.result(id), Some(side as u32));
        refused!(t.c.try_vote(&t.admins[1], &id, &side), Error::Settled);
        let (winner, loser) = if side == Side::Yes { (0, 1) } else { (1, 0) };
        assert_eq!(t.worth(loser), if loser == 1 { 800 * ONE } else { 580 * ONE });
        // All but what rounding leaves.
        assert!((2000 * ONE - t.worth(0) - t.worth(1)) < 3 && t.worth(winner) > 1000 * ONE);
    }
}

#[test]
fn opens_price_markets_on_known_assets_only_and_signs_for_them() {
    let t = setup();
    let id = t.on_price(100_000);
    let target = Target { asset: Symbol::new(&t.env, "BTC"), price: 100_000 * ONE };
    assert_eq!((t.c.get(&id).0, t.c.get(&id).3), (Some(target), CLOSES + DAY));
    assert_eq!(t.market.get_market(&id).creator, t.p[0]);
    let open = |asset: &str, price: i128| {
        let (q, r, s) = (t.text("Is it up?"), t.text("YES if the price is up."), t.text("oracles"));
        t.c.try_open(&t.p[0], &q, &r, &s, &CLOSES, &Symbol::new(&t.env, asset), &price)
    };
    refused!(open("DOGE", ONE), Error::BadInput);
    refused!(open("BTC", 0), Error::BadInput);
    // Nothing of this works without the signature of the one it names.
    t.env.set_auths(&[]);
    assert!(open("BTC", ONE).is_err());
    t.at(CLOSES);
    let event = 1;
    assert!(t.c.try_answer(&t.p[0], &event, &Side::Yes).is_err());
    assert!(t.c.try_vote(&t.admins[0], &event, &Side::Yes).is_err());
}
