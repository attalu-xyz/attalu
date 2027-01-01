//! Yes/no markets that anyone can open, one order book each. For now one admin says how
//! a market ended, and has to be trusted with it.
//!
//! One YES and one NO ticket are always backed by one dollar. Every order is a bid
//! for one side, paid in cash or with a ticket of the other side, so selling YES at
//! 40 is bidding 60 for NO. Two bids meet when they add up to a dollar.
#![no_std]
use soroban_sdk::{
    Address, Env, String, Vec, contract, contracterror, contractevent, contractimpl, contracttype,
    panic_with_error, token,
};

mod book;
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

#[contracttype]
#[derive(Clone, Debug)]
pub struct Market {
    pub creator: Address,
    pub question: String,
    /// Where anyone can look up the result.
    pub source: String,
    /// The answer may be known from this time on: the admin can resolve the market and
    /// bets make no new pairs. Tickets still change hands.
    pub opens: u64,
    /// YES and NO tickets there are of each, until the market is settled.
    pub pairs: i128,
    /// Prices with bids for a side, one bit per cent, by what the bids are paid with:
    /// cash, or tickets of the other side.
    pub yes_cash: u128,
    pub yes_tickets: u128,
    pub no_cash: u128,
    pub no_tickets: u128,
    /// The final answer, 0 YES or 1 NO.
    pub result: Option<u32>,
}
impl Market {
    fn cash(&self, s: Side) -> u128 {
        if s == Side::Yes { self.yes_cash } else { self.no_cash }
    }
    fn tickets(&self, s: Side) -> u128 {
        if s == Side::Yes { self.yes_tickets } else { self.no_tickets }
    }
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Order {
    pub owner: Address,
    pub market: u32,
    pub side: Side,
    pub price: u32,
    pub qty: i128,
    /// Paid with tickets of the other side instead of cash.
    pub by_ticket: bool,
}

/// Tickets wanted at one price, by what the bids are paid with. From the opening on a
/// new cash bid meets only `tickets`.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Row {
    pub price: u32,
    pub cash: i128,
    pub tickets: i128,
}

/// What `bid` did: the number of the order left in the book, or 0, and the tickets it
/// gave back unbought because the bid would have met more orders than it may.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Placed {
    pub order: u32,
    pub unfilled: i128,
}

#[contracttype]
pub enum Key {
    Token,
    Admin,
    Markets,
    Orders,
    Market(u32),
    /// The rules of a market. Apart from it, as a market is written again on every bet.
    Rules(u32),
    Order(u32),
    /// Market, side, price, paid with tickets.
    Level(u32, Side, u32, bool),
    /// Open orders of one person in one market.
    Mine(u32, Address),
    Cash(Address),
    Tickets(u32, Address),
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
    NotEnough = 7,
    LevelFull = 9,
    NoSuchOrder = 10,
    TooManyOrders = 13,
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
    pub fn __constructor(env: Env, token: Address, admin: Address) {
        env.storage().instance().set(&Key::Token, &token);
        env.storage().instance().set(&Key::Admin, &admin);
    }

    /// Opens a market. Anyone may.
    pub fn open(
        env: Env,
        creator: Address,
        question: String,
        rules: String,
        source: String,
        opens: u64,
    ) -> u32 {
        creator.require_auth();
        let now = env.ledger().timestamp();
        let sized = (8..=200).contains(&question.len()) && (4..=200).contains(&source.len());
        ensure(&env, sized && opens > now && opens - now <= 366 * DAY, Error::BadInput);
        ensure(&env, (20..=2000).contains(&rules.len()), Error::BadInput);
        let id = number(&env, Key::Markets);
        let m = Market {
            creator: creator.clone(),
            question,
            source,
            opens,
            pairs: 0,
            yes_cash: 0,
            yes_tickets: 0,
            no_cash: 0,
            no_tickets: 0,
            result: None,
        };
        save(&env, &Key::Rules(id), &rules);
        save(&env, &Key::Market(id), &m);
        Opened { market: id, creator }.publish(&env);
        id
    }

    /// Bids `price` cents each for `qty` tickets of `side`. `by_ticket` pays with
    /// tickets of the other side, which is how a holder sells. A bid meets ten orders at
    /// most; if more would meet it, the rest is not bought and what it paid goes back:
    /// cash to the balance here, tickets to their holder.
    /// Before `opens` two cash bids make a new pair, after it they pass each other by.
    pub fn bid(env: Env, who: Address, id: u32, side: Side, price: u32, qty: i128, by_ticket: bool) -> Placed {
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

    /// Says how a market ended. Only the admin, once, and not before `opens`.
    pub fn resolve(env: Env, id: u32, result: Side) {
        Self::admin(env.clone()).require_auth();
        let mut m = market(&env, id);
        ensure(&env, m.result.is_none(), Error::Settled);
        ensure(&env, env.ledger().timestamp() >= m.opens, Error::TooEarly);
        m.result = Some(result as u32);
        save(&env, &Key::Market(id), &m);
        Resolved { market: id, result }.publish(&env);
    }

    /// Pays a dollar for each winning ticket of `who` into their balance here. Anyone
    /// may call it for anyone, and again after an order gave tickets back.
    pub fn claim(env: Env, who: Address, id: u32) -> i128 {
        let result = market(&env, id).result;
        let win = Side::from(result.unwrap_or_else(|| fail(&env, Error::NotSettled)));
        let pay = *tickets(&env, id, &who).of(win) * ONE;
        env.storage().persistent().remove(&Key::Tickets(id, who.clone()));
        credit(&env, &who, pay);
        pay
    }

    /// Adds to the balance of `to` here, from the wallet of `from`.
    pub fn deposit(env: Env, from: Address, to: Address, amount: i128) {
        from.require_auth();
        // A balance of this contract's own could never be withdrawn.
        ensure(&env, amount > 0 && to != env.current_contract_address(), Error::BadInput);
        usdc(&env).transfer(&from, env.current_contract_address(), &amount);
        credit(&env, &to, amount);
    }

    /// Sends the balance of `who` held here to `to`, which may be another address: a
    /// hidden account needs no trustline of its own that way.
    pub fn withdraw(env: Env, who: Address, to: Address) -> i128 {
        who.require_auth();
        // Sent here, the money would belong to nobody.
        ensure(&env, to != env.current_contract_address(), Error::BadInput);
        let amount = cash(&env, &who);
        if amount > 0 {
            env.storage().persistent().remove(&Key::Cash(who));
            usdc(&env).transfer(&env.current_contract_address(), &to, &amount);
        }
        amount
    }

    pub fn admin(env: Env) -> Address {
        env.storage().instance().get(&Key::Admin).unwrap()
    }
    pub fn get_market(env: Env, id: u32) -> Market {
        market(&env, id)
    }
    /// When YES wins. In every other case NO wins; they never change.
    pub fn get_rules(env: Env, id: u32) -> String {
        env.storage().persistent().get(&Key::Rules(id)).unwrap_or_else(|| fail(&env, Error::NoSuchMarket))
    }
    pub fn count(env: Env) -> u32 {
        env.storage().instance().get(&Key::Markets).unwrap_or(0)
    }
    pub fn get_order(env: Env, order: u32) -> Option<Order> {
        env.storage().persistent().get(&Key::Order(order))
    }
    /// The bids for YES and the bids for NO, each with the best price first.
    pub fn book(env: Env, id: u32) -> (Vec<Row>, Vec<Row>) {
        (book::rows(&env, id, Side::Yes), book::rows(&env, id, Side::No))
    }
    /// The open orders of `who` in market `id` with their numbers, oldest first.
    pub fn orders(env: Env, who: Address, id: u32) -> Vec<(u32, Order)> {
        book::orders(&env, who, id)
    }
    /// Tickets of `who` in market `id`, and cash held here.
    pub fn holdings(env: Env, who: Address, id: u32) -> (Pair, i128) {
        (tickets(&env, id, &who), cash(&env, &who))
    }
}
