//! Yes/no markets that anyone can open, one order book each, settled without a judge.
//!
//! One YES and one NO ticket are always backed by one dollar. Every order is a bid
//! for one side, paid in cash or with a ticket of the other side, so selling YES at
//! 40 is bidding 60 for NO. Two bids meet when they add up to a dollar.
//!
//! To say YES you stake NO tickets, and the reverse. See `back`.
#![no_std]
use soroban_sdk::{
    Address, Env, String, Vec, contract, contracterror, contractevent, contractimpl, contracttype,
    panic_with_error, token,
};

mod book;
mod dispute;
#[cfg(test)]
mod test;

/// One dollar in the token's smallest unit, and one cent.
pub const ONE: i128 = 10_000_000;
pub const CENT: i128 = ONE / 100;
const DAY: u64 = 86_400;
const TTL: u32 = 60 * 17_280;

#[contracttype]
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
#[repr(u32)]
pub enum Side {
    Yes = 0,
    No = 1,
}
impl Side {
    pub fn from(n: u32) -> Side {
        if n == 0 { Side::Yes } else { Side::No }
    }
    pub fn other(self) -> Side {
        if self == Side::Yes { Side::No } else { Side::Yes }
    }
}

#[contracttype]
#[derive(Clone, Copy, Default, Debug, PartialEq, Eq)]
pub struct Pair {
    pub yes: i128,
    pub no: i128,
}
impl Pair {
    pub fn of(&mut self, s: Side) -> &mut i128 {
        if s == Side::Yes { &mut self.yes } else { &mut self.no }
    }
}

/// The open answer of a dispute. Round n+1 is being filled against `answer`.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Claim {
    pub answer: Side,
    /// Filled rounds so far.
    pub round: u32,
    /// Tickets the other answer has to stake before `deadline`, and has staked.
    pub need: i128,
    pub got: i128,
    pub deadline: u64,
    /// Tickets staked for each answer in filled rounds.
    pub staked: Pair,
}

#[contracttype]
#[derive(Clone, Debug)]
pub struct Market {
    pub creator: Address,
    pub question: String,
    /// Where anyone can look up the result.
    pub source: String,
    /// No answer is accepted before this time.
    pub opens: u64,
    /// Length of the shortest dispute round.
    pub window: u64,
    pub pairs: i128,
    /// Non-empty price levels of each side, one bit per cent.
    pub yes_levels: u128,
    pub no_levels: u128,
    /// The final answer, 0 YES or 1 NO.
    pub result: Option<u32>,
}

#[contracttype]
#[derive(Clone, Debug)]
pub struct Order {
    pub owner: Address,
    pub market: u32,
    pub side: Side,
    pub price: u32,
    pub qty: i128,
    /// Paid with tickets of the other side instead of cash.
    pub by_ticket: bool,
}

#[contracttype]
pub enum Key {
    Token,
    Markets,
    Orders,
    Market(u32),
    /// The rules of a market. Apart from it, as a market is written again on every bet.
    Rules(u32),
    Order(u32),
    Claim(u32),
    /// Order numbers at one price, oldest first.
    Level(u32, Side, u32),
    Cash(Address),
    Tickets(u32, Address),
    /// Tickets one person staked in one round.
    Stake(u32, u32, Address),
}

#[contracterror]
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
#[repr(u32)]
pub enum Error {
    NoSuchMarket = 1,
    BadInput = 2,
    Settled = 3,
    NotSettled = 4,
    TooEarly = 5,
    TooLate = 6,
    NotEnough = 7,
    LevelFull = 9,
    NoSuchOrder = 10,
    WrongAnswer = 11,
    TooManyFills = 12,
}

#[contractevent]
pub struct Opened {
    #[topic]
    pub market: u32,
    pub creator: Address,
}
#[contractevent]
pub struct Traded {
    #[topic]
    pub market: u32,
    pub yes_price: u32,
    pub qty: i128,
}
#[contractevent]
pub struct Answered {
    #[topic]
    pub market: u32,
    pub answer: Side,
    pub round: u32,
    pub need: i128,
    pub deadline: u64,
}
#[contractevent]
pub struct Resolved {
    #[topic]
    pub market: u32,
    pub result: Side,
}

pub(crate) fn fail(env: &Env, e: Error) -> ! {
    panic_with_error!(env, e)
}
pub(crate) fn ensure(env: &Env, ok: bool, e: Error) {
    if !ok {
        fail(env, e)
    }
}
pub(crate) fn save<V: soroban_sdk::IntoVal<Env, soroban_sdk::Val>>(env: &Env, k: &Key, v: &V) {
    let s = env.storage().persistent();
    s.set(k, v);
    s.extend_ttl(k, TTL / 2, TTL);
}
pub(crate) fn market(env: &Env, id: u32) -> Market {
    let m = env.storage().persistent().get(&Key::Market(id));
    m.unwrap_or_else(|| fail(env, Error::NoSuchMarket))
}
pub(crate) fn cash(env: &Env, who: &Address) -> i128 {
    env.storage().persistent().get(&Key::Cash(who.clone())).unwrap_or(0)
}
pub(crate) fn credit(env: &Env, who: &Address, amount: i128) {
    if amount != 0 {
        save(env, &Key::Cash(who.clone()), &(cash(env, who) + amount));
    }
}
/// Takes `amount` from the balance held here, and the rest from the wallet.
pub(crate) fn charge(env: &Env, who: &Address, amount: i128) {
    let have = cash(env, who);
    let here = have.min(amount);
    if here > 0 {
        save(env, &Key::Cash(who.clone()), &(have - here));
    }
    if amount > here {
        usdc(env).transfer(who, env.current_contract_address(), &(amount - here));
    }
}
pub(crate) fn tickets(env: &Env, id: u32, who: &Address) -> Pair {
    env.storage().persistent().get(&Key::Tickets(id, who.clone())).unwrap_or_default()
}
/// Adds `n` tickets, or takes them if negative.
pub(crate) fn give(env: &Env, id: u32, who: &Address, side: Side, n: i128) {
    let mut t = tickets(env, id, who);
    *t.of(side) += n;
    ensure(env, *t.of(side) >= 0, Error::NotEnough);
    save(env, &Key::Tickets(id, who.clone()), &t);
}
fn usdc(env: &Env) -> token::Client<'_> {
    token::Client::new(env, &env.storage().instance().get(&Key::Token).unwrap())
}
pub(crate) fn number(env: &Env, k: Key) -> u32 {
    let s = env.storage().instance();
    let n: u32 = s.get(&k).unwrap_or(0) + 1;
    s.set(&k, &n);
    s.extend_ttl(TTL / 2, TTL);
    n
}

#[contract]
pub struct Contract;

#[contractimpl]
impl Contract {
    pub fn __constructor(env: Env, token: Address) {
        env.storage().instance().set(&Key::Token, &token);
    }

    /// Opens a market. Anyone may.
    pub fn open(
        env: Env,
        creator: Address,
        question: String,
        rules: String,
        source: String,
        opens: u64,
        window: u64,
    ) -> u32 {
        creator.require_auth();
        let now = env.ledger().timestamp();
        let sized = (8..=200).contains(&question.len()) && (4..=200).contains(&source.len());
        ensure(&env, sized && opens > now && opens - now <= 366 * DAY, Error::BadInput);
        ensure(&env, (300..=7 * DAY).contains(&window), Error::BadInput);
        ensure(&env, (20..=2000).contains(&rules.len()), Error::BadInput);
        let id = number(&env, Key::Markets);
        let m = Market {
            creator: creator.clone(),
            question,
            source,
            opens,
            window,
            pairs: 0,
            yes_levels: 0,
            no_levels: 0,
            result: None,
        };
        save(&env, &Key::Rules(id), &rules);
        save(&env, &Key::Market(id), &m);
        Opened { market: id, creator }.publish(&env);
        id
    }

    /// Bids `price` cents each for `qty` tickets of `side`. `by_ticket` pays with
    /// tickets of the other side, which is how a holder sells. Returns the number
    /// of the order left in the book, or 0.
    pub fn bid(env: Env, who: Address, id: u32, side: Side, price: u32, qty: i128, by_ticket: bool) -> u32 {
        who.require_auth();
        book::bid(&env, who, id, side, price, qty, by_ticket)
    }

    /// Takes an order out of the book and gives back what it held.
    pub fn cancel(env: Env, order: u32) {
        book::cancel(&env, order)
    }

    /// Turns `qty` YES and `qty` NO tickets back into dollars, at any time.
    pub fn merge(env: Env, who: Address, id: u32, qty: i128) {
        who.require_auth();
        ensure(&env, qty > 0, Error::BadInput);
        let mut m = market(&env, id);
        give(&env, id, &who, Side::Yes, -qty);
        give(&env, id, &who, Side::No, -qty);
        m.pairs -= qty;
        save(&env, &Key::Market(id), &m);
        credit(&env, &who, qty * ONE);
    }

    /// Stakes up to `qty` tickets for `answer` and returns how many were taken.
    /// The stake is tickets of the other side. With `mint` the contract makes them:
    /// it takes a dollar for each pair and leaves the `answer` half with `who`.
    pub fn back(env: Env, who: Address, id: u32, answer: Side, qty: i128, mint: bool) -> i128 {
        who.require_auth();
        dispute::back(&env, who, id, answer, qty, mint)
    }

    /// Makes the open answer final once nobody has out-staked it in time.
    pub fn settle(env: Env, id: u32) -> Side {
        dispute::settle(&env, id)
    }

    /// Pays the winning tickets and stakes of `who` into their balance here.
    /// Anyone may call it for anyone.
    pub fn claim(env: Env, who: Address, id: u32) -> i128 {
        dispute::claim(&env, who, id)
    }

    /// Adds to the balance of `to` here, from the wallet of `from`.
    pub fn deposit(env: Env, from: Address, to: Address, amount: i128) {
        from.require_auth();
        ensure(&env, amount > 0, Error::BadInput);
        usdc(&env).transfer(&from, env.current_contract_address(), &amount);
        credit(&env, &to, amount);
    }

    /// Sends the balance held here to the wallet.
    pub fn withdraw(env: Env, who: Address) -> i128 {
        who.require_auth();
        let amount = cash(&env, &who);
        if amount > 0 {
            env.storage().persistent().remove(&Key::Cash(who.clone()));
            usdc(&env).transfer(&env.current_contract_address(), &who, &amount);
        }
        amount
    }

    pub fn get_market(env: Env, id: u32) -> Market {
        market(&env, id)
    }
    /// When YES wins. In every other case NO wins; they never change.
    pub fn get_rules(env: Env, id: u32) -> String {
        env.storage().persistent().get(&Key::Rules(id)).unwrap_or_else(|| fail(&env, Error::NoSuchMarket))
    }
    /// The dispute of a market, once somebody has answered.
    pub fn get_claim(env: Env, id: u32) -> Option<Claim> {
        env.storage().persistent().get(&Key::Claim(id))
    }
    /// Tickets `who` staked in one round.
    pub fn staked(env: Env, id: u32, round: u32, who: Address) -> i128 {
        env.storage().persistent().get(&Key::Stake(id, round, who)).unwrap_or(0)
    }
    pub fn count(env: Env) -> u32 {
        env.storage().instance().get(&Key::Markets).unwrap_or(0)
    }
    pub fn get_order(env: Env, order: u32) -> Option<Order> {
        env.storage().persistent().get(&Key::Order(order))
    }
    /// The orders at one price, oldest first.
    pub fn level(env: Env, id: u32, side: Side, price: u32) -> Vec<u32> {
        book::level(&env, id, side, price)
    }
    /// Tickets of `who` in market `id`, and cash held here.
    pub fn holdings(env: Env, who: Address, id: u32) -> (Pair, i128) {
        (tickets(&env, id, &who), cash(&env, &who))
    }
}
