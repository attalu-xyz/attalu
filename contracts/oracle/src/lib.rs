//! Says how markets end. It is the admin of the market contract, and nobody is its own.
//!
//! A market on a price is settled by the mean of three price oracles at the closing time.
//! For any other market somebody answers and puts down a bond; whoever disagrees puts down
//! twice as much. An answer that stands for a whole window is the result. After the fifth
//! answer two of three admins decide. Not audited.
#![no_std]
use soroban_sdk::{
    Address, BytesN, Env, IntoVal, Map, String, Symbol, Val, Vec,
    auth::{ContractContext, InvokerContractAuthEntry, SubContractInvocation},
    contract, contracterror, contractimpl, contracttype, panic_with_error, token, vec,
};

mod feeds;
#[cfg(test)]
mod test;

pub use feeds::Feed;

const DAY: u64 = 86_400;
const TTL: u32 = 60 * 17_280;
/// The first bond, $20 in the token's smallest unit. Every later one is twice the one before.
pub const BOND: i128 = 20 * 10_000_000;
/// With this many answers the admins decide.
pub const ROUNDS: u32 = 5;
/// Votes of the three admins that decide.
const MAJORITY: u32 = 2;
/// After closing the oracles get this long to write the last price from before it, so that
/// everybody who settles the market settles it with the same prices. Chainlink dates a price
/// by its report: on the test network those were written up to 39 s later.
const SETTLE_AFTER: u64 = 300;
/// A price market without a result after this long is answered by people: the oracles were
/// silent or too far apart, and by then they have forgotten the price.
const PEOPLE_AFTER: u64 = DAY;

/// As the market contract numbers them.
#[contracttype]
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
#[repr(u32)]
pub enum Side {
    Yes = 0,
    No = 1,
}

/// YES wins if `asset` costs `price` or more, in the token's smallest unit.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Target {
    pub asset: Symbol,
    pub price: i128,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Claim {
    /// The last answer, which stands unless somebody disagrees before `deadline`.
    pub answer: Side,
    pub deadline: u64,
    /// Who put down each bond, oldest first. The answers alternate.
    pub bonds: Vec<Address>,
    pub votes: Map<Address, Side>,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Config {
    pub token: Address,
    pub market: Address,
    pub admins: Vec<Address>,
    /// Seconds an answer has to stand.
    pub window: u64,
    pub reflector: Address,
    pub redstone: Address,
    pub chainlink: Address,
    /// The assets a market can be on.
    pub feeds: Map<Symbol, Feed>,
}

#[contracttype]
enum Key {
    Config,
    Target(u32),
    Claim(u32),
}

/// Numbers the market and the token do not use, as their errors pass through here.
#[contracterror]
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
#[repr(u32)]
pub enum Error {
    BadInput = 101,
    Settled = 102,
    TooEarly = 103,
    TooLate = 104,
    NotAdmin = 105,
    /// An oracle has no price for the closing time, or they are too far apart.
    NoPrice = 106,
}

#[soroban_sdk::contractclient(name = "MarketClient")]
#[allow(dead_code)]
trait Market {
    fn open(env: Env, creator: Address, question: String, rules: String, source: String, opens: u64) -> u32;
    fn get_market(env: Env, id: u32) -> Map<Symbol, Val>;
    fn resolve(env: Env, id: u32, result: Side);
    fn deposit(env: Env, from: Address, to: Address, amount: i128);
}

fn ensure(env: &Env, ok: bool, e: Error) {
    if !ok {
        panic_with_error!(env, e)
    }
}
fn save<V: IntoVal<Env, Val>>(env: &Env, k: &Key, v: &V) {
    let s = env.storage().persistent();
    s.set(k, v);
    s.extend_ttl(k, TTL / 2, TTL);
}
fn target(env: &Env, id: u32) -> Option<Target> {
    env.storage().persistent().get(&Key::Target(id))
}
fn claim(env: &Env, id: u32) -> Option<Claim> {
    env.storage().persistent().get(&Key::Claim(id))
}
/// When the market closes. Refuses one that has its result.
fn closing(env: &Env, config: &Config, id: u32) -> u64 {
    let m = MarketClient::new(env, &config.market).get_market(&id);
    ensure(env, m.get(Symbol::new(env, "result")).unwrap().is_void(), Error::Settled);
    m.get(Symbol::new(env, "opens")).unwrap().into_val(env)
}
fn bond(round: u32) -> i128 {
    BOND << round
}
fn people_from(closes: u64, target: &Option<Target>) -> u64 {
    closes + if target.is_some() { PEOPLE_AFTER } else { 0 }
}

/// Sets the result and shares all bonds among those who gave it, by what they put down.
/// The money goes to their balances in the market: unlike a wallet, those always take it.
fn finish(env: &Env, config: &Config, id: u32, result: Side) -> Side {
    let market = MarketClient::new(env, &config.market);
    market.resolve(&id, &result);
    let Some(c) = claim(env, id) else { return result };
    env.storage().persistent().remove(&Key::Claim(id));
    let n = c.bonds.len();
    // The last answer and every second one before it agree.
    let last = if result == c.answer { n - 1 } else { n - 2 };
    let right = || (0..=last).rev().step_by(2);
    let all: i128 = (0..n).map(bond).sum();
    let won: i128 = right().map(bond).sum();
    let this = env.current_contract_address();
    for round in right() {
        let pay = bond(round) * all / won;
        // The market takes the money from this contract, one call deeper.
        env.authorize_as_current_contract(vec![
            env,
            InvokerContractAuthEntry::Contract(SubContractInvocation {
                context: ContractContext {
                    contract: config.token.clone(),
                    fn_name: Symbol::new(env, "transfer"),
                    args: (&this, &config.market, pay).into_val(env),
                },
                sub_invocations: vec![env],
            }),
        ]);
        market.deposit(&this, &c.bonds.get_unchecked(round), &pay);
    }
    result
}

#[contract]
pub struct Contract;

#[contractimpl]
impl Contract {
    pub fn __constructor(env: Env, config: Config) {
        let a = &config.admins;
        let three = a.len() == 3 && a.iter().enumerate().all(|(i, x)| a.first_index_of(x) == Some(i as u32));
        ensure(&env, three && config.window > 0, Error::BadInput);
        env.storage().instance().set(&Key::Config, &config);
    }

    /// Opens a market on a price: YES wins if `asset` costs `price` or more at `opens`.
    /// Any other market is opened at the market contract itself.
    #[allow(clippy::too_many_arguments)]
    pub fn open(
        env: Env,
        creator: Address,
        question: String,
        rules: String,
        source: String,
        opens: u64,
        asset: Symbol,
        price: i128,
    ) -> u32 {
        creator.require_auth();
        let config = Self::config(env.clone());
        ensure(&env, config.feeds.contains_key(asset.clone()) && price > 0, Error::BadInput);
        let id = MarketClient::new(&env, &config.market).open(&creator, &question, &rules, &source, &opens);
        save(&env, &Key::Target(id), &Target { asset, price });
        env.storage().instance().extend_ttl(TTL / 2, TTL);
        id
    }

    /// Answers a closed market, or disagrees with its last answer, and puts down the bond.
    pub fn answer(env: Env, who: Address, id: u32, side: Side) {
        who.require_auth();
        let config = Self::config(env.clone());
        let now = env.ledger().timestamp();
        let closes = closing(&env, &config, id);
        let mut c = match claim(&env, id) {
            Some(c) => {
                ensure(&env, c.bonds.len() < ROUNDS && now < c.deadline, Error::TooLate);
                ensure(&env, side != c.answer, Error::BadInput);
                c
            }
            None => {
                ensure(&env, now >= people_from(closes, &target(&env, id)), Error::TooEarly);
                Claim { answer: side, deadline: 0, bonds: vec![&env], votes: Map::new(&env) }
            }
        };
        let this = env.current_contract_address();
        token::Client::new(&env, &config.token).transfer(&who, &this, &bond(c.bonds.len()));
        c.answer = side;
        c.deadline = now + config.window;
        c.bonds.push_back(who);
        save(&env, &Key::Claim(id), &c);
        env.storage().instance().extend_ttl(TTL / 2, TTL);
    }

    /// Gives a market its result, once the last answer has stood long enough or, on a
    /// price, from the three oracles. Anyone may, and the result does not depend on who.
    pub fn settle(env: Env, id: u32) -> Side {
        let config = Self::config(env.clone());
        let now = env.ledger().timestamp();
        let closes = closing(&env, &config, id);
        let result = match (claim(&env, id), target(&env, id)) {
            (Some(c), _) => {
                ensure(&env, c.bonds.len() < ROUNDS && now >= c.deadline, Error::TooEarly);
                c.answer
            }
            (None, Some(t)) => {
                ensure(&env, now >= closes + SETTLE_AFTER, Error::TooEarly);
                let reached = feeds::reached(&env, &config, &t, closes);
                match reached.unwrap_or_else(|| panic_with_error!(&env, Error::NoPrice)) {
                    true => Side::Yes,
                    false => Side::No,
                }
            }
            (None, None) => panic_with_error!(&env, Error::TooEarly),
        };
        finish(&env, &config, id, result)
    }

    /// One admin's vote after the last round. The second vote for a side sets the result.
    pub fn vote(env: Env, admin: Address, id: u32, side: Side) {
        admin.require_auth();
        let config = Self::config(env.clone());
        ensure(&env, config.admins.contains(&admin), Error::NotAdmin);
        closing(&env, &config, id);
        let c = claim(&env, id).filter(|c| c.bonds.len() == ROUNDS);
        let mut c = c.unwrap_or_else(|| panic_with_error!(&env, Error::TooEarly));
        // A second vote of one admin replaces the first.
        c.votes.set(admin, side);
        save(&env, &Key::Claim(id), &c);
        if c.votes.values().iter().filter(|v| *v == side).count() as u32 == MAJORITY {
            finish(&env, &config, id, side);
        }
    }

    pub fn config(env: Env) -> Config {
        env.storage().instance().get(&Key::Config).unwrap()
    }
    /// The condition of a price market, the answer so far, the next bond (0 once the admins
    /// decide) and the time from which people may answer.
    pub fn get(env: Env, id: u32) -> (Option<Target>, Option<Claim>, i128, u64) {
        let config = Self::config(env.clone());
        let (target, claim) = (target(&env, id), claim(&env, id));
        let round = claim.as_ref().map_or(0, |c| c.bonds.len());
        let m = MarketClient::new(&env, &config.market).get_market(&id);
        let closes: u64 = m.get(Symbol::new(&env, "opens")).unwrap().into_val(&env);
        let people_from = people_from(closes, &target);
        (target, claim, if round < ROUNDS { bond(round) } else { 0 }, people_from)
    }
}
