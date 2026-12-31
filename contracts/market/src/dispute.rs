//! Settling without a judge.
//!
//! An answer stands once nobody out-stakes it in time. The stake for an answer is
//! tickets that are worthless if it is true, so the truth is cheap to back and a
//! lie is expensive. Everyone on a side fills a round together; stakes stay locked,
//! and the losing stakes go only to those who staked for the final answer.
use crate::*;

// The ladder. All its numbers are in these three; only one test repeats them
// (`stakes_and_deadlines_depend_on_the_round_alone`).

/// Tickets the first answer needs, from one person. Not a share of the pairs: anyone can
/// make pairs and merge them again for nothing, and so raise the stakes for everybody.
const FIRST: i128 = 20;
/// Tickets needed to answer a round of `last`, the same for both answers: the market
/// price says nothing about the truth. It must keep growing by a factor, or a ladder
/// could get so long that `claim` no longer fits a transaction.
fn next(last: i128) -> i128 {
    last * 2
}
/// Windows to answer round `n`; more as stakes grow.
fn windows(n: u32) -> u64 {
    match n {
        1..=3 => 1,
        4..=5 => 2,
        _ => 3,
    }
}

pub fn back(env: &Env, who: Address, id: u32, answer: Side, qty: i128, mint: bool) -> i128 {
    let mut m = market(env, id);
    let now = env.ledger().timestamp();
    ensure(env, m.result.is_none(), Error::Settled);
    ensure(env, qty > 0, Error::BadInput);
    ensure(env, now >= m.opens, Error::TooEarly);
    let mut c = match env.storage().persistent().get::<_, Claim>(&Key::Claim(id)) {
        Some(c) => {
            ensure(env, now < c.deadline, Error::TooLate);
            ensure(env, answer != c.answer, Error::WrongAnswer);
            c
        }
        None => {
            let need = FIRST;
            ensure(env, qty >= need, Error::NotEnough);
            Claim { answer: answer.other(), round: 0, need, got: 0, deadline: 0, staked: Pair::default() }
        }
    };
    let n = qty.min(c.need - c.got);
    if mint {
        charge(env, &who, n * ONE);
        m.pairs += n;
        give(env, id, &who, answer, n);
    } else {
        give(env, id, &who, answer.other(), -n);
    }
    let round = c.round + 1;
    let key = Key::Stake(id, round, who);
    save(env, &key, &(env.storage().persistent().get(&key).unwrap_or(0) + n));
    c.got += n;
    if c.got == c.need {
        *c.staked.of(answer) += c.got;
        c.need = next(c.need);
        c.deadline = now + m.window * windows(round);
        (c.answer, c.round, c.got) = (answer, round, 0);
        Answered { market: id, answer, round, need: c.need, deadline: c.deadline }.publish(env);
    }
    save(env, &Key::Claim(id), &c);
    save(env, &Key::Market(id), &m);
    n
}

pub fn settle(env: &Env, id: u32) -> Side {
    let mut m = market(env, id);
    ensure(env, m.result.is_none(), Error::Settled);
    let c: Option<Claim> = env.storage().persistent().get(&Key::Claim(id));
    let c = c.unwrap_or_else(|| fail(env, Error::TooEarly));
    ensure(env, env.ledger().timestamp() >= c.deadline, Error::TooEarly);
    let result = c.answer;
    m.result = Some(result as u32);
    save(env, &Key::Market(id), &m);
    Resolved { market: id, result }.publish(env);
    result
}

pub fn claim(env: &Env, who: Address, id: u32) -> i128 {
    let m = market(env, id);
    let win = Side::from(m.result.unwrap_or_else(|| fail(env, Error::NotSettled)));
    let store = env.storage().persistent();
    let mut c: Claim = store.get(&Key::Claim(id)).unwrap();
    let mut pay = *tickets(env, id, &who).of(win) * ONE;
    store.remove(&Key::Tickets(id, who.clone()));
    let (lost, won) = (*c.staked.of(win.other()), *c.staked.of(win));
    for r in 1..=c.round + 1 {
        let key = Key::Stake(id, r, who.clone());
        let Some(n) = store.get::<_, i128>(&key) else { continue };
        store.remove(&key);
        if r > c.round {
            // An unfinished round gets its tickets back; they are winning tickets.
            pay += n * ONE;
        } else if (c.round - r).is_multiple_of(2) {
            // The last filled round gave the final answer, so did every second one before.
            pay += n * lost * ONE / won;
        }
    }
    credit(env, &who, pay);
    pay
}
