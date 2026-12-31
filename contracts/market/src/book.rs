use crate::*;

/// Orders one bid may meet, and orders one price may hold.
const FILLS: u32 = 10;
/// shortcut: a full level turns bids away, so many tiny orders can block one cent; add a minimum size if it happens.
const LEVEL: u32 = 50;

/// The middle of the book over time, in half cents of YES. Prices come from
/// resting bids, which anyone can hit, and not from trades, which one person can
/// make alone.
#[contracttype]
#[derive(Clone, Debug)]
pub struct Price {
    mid: u32,
    since: u64,
    sum: u64,
    /// Two older points of `sum`, a day or more apart.
    at: u64,
    at_sum: u64,
    before: u64,
    before_sum: u64,
}
impl Price {
    pub fn new(now: u64) -> Price {
        Price { mid: 100, since: now, sum: 0, at: now, at_sum: 0, before: now, before_sum: 0 }
    }
    fn tick(&mut self, now: u64) {
        self.sum += self.mid as u64 * (now - self.since);
        self.since = now;
        if now - self.at >= DAY {
            (self.before, self.before_sum) = (self.at, self.at_sum);
            (self.at, self.at_sum) = (now, self.sum);
        }
    }
    /// The side the book has held at 80 cents or more, on average over the last days.
    pub fn favoured(&mut self, now: u64) -> Option<Side> {
        self.tick(now);
        let avg = (self.sum - self.before_sum).checked_div(now - self.before)?;
        if avg >= 160 {
            Some(Side::Yes)
        } else if avg <= 40 {
            Some(Side::No)
        } else {
            None
        }
    }
}

fn levels(m: &mut Market, s: Side) -> &mut u128 {
    if s == Side::Yes { &mut m.yes_levels } else { &mut m.no_levels }
}
/// The highest bid, or 0.
fn best(levels: u128) -> u32 {
    127 - levels.leading_zeros().min(127)
}
/// Must run after every change of the book.
fn reprice(env: &Env, m: &mut Market) {
    m.price.tick(env.ledger().timestamp());
    let (y, n) = (best(m.yes_levels), best(m.no_levels));
    // One empty side says nothing about the price.
    m.price.mid = if y == 0 || n == 0 { 100 } else { y + 100 - n };
}
pub fn level(env: &Env, id: u32, side: Side, price: u32) -> Vec<u32> {
    env.storage().persistent().get(&Key::Level(id, side, price)).unwrap_or(Vec::new(env))
}
fn set_level(env: &Env, m: &mut Market, id: u32, side: Side, price: u32, l: &Vec<u32>) {
    let k = Key::Level(id, side, price);
    if l.is_empty() {
        env.storage().persistent().remove(&k);
        *levels(m, side) &= !(1 << price);
    } else {
        save(env, &k, l);
        *levels(m, side) |= 1 << price;
    }
}
/// One side of a trade at `price`: a cash bid gets its ticket, a ticket bid its cash.
fn fill(env: &Env, id: u32, who: &Address, side: Side, price: u32, qty: i128, by_ticket: bool) {
    if by_ticket {
        credit(env, who, (100 - price as i128) * CENT * qty);
    } else {
        give(env, id, who, side, qty);
    }
}

pub fn bid(env: &Env, who: Address, id: u32, side: Side, price: u32, qty: i128, by_ticket: bool) -> u32 {
    let mut m = market(env, id);
    ensure(env, m.result.is_none(), Error::Settled);
    ensure(env, (1..=99).contains(&price) && (1..=1_000_000).contains(&qty), Error::BadInput);
    let (other, mut left, mut fills) = (side.other(), qty, 0);
    if by_ticket {
        give(env, id, &who, other, -qty);
    } else {
        charge(env, &who, price as i128 * CENT * qty);
    }
    let mut spare = 0;
    while left > 0 {
        let p = best(*levels(&mut m, other));
        if p == 0 || p + price < 100 {
            break;
        }
        let mut l = level(env, id, other, p);
        while left > 0 && !l.is_empty() {
            fills += 1;
            ensure(env, fills <= FILLS, Error::TooManyFills);
            let no = l.get_unchecked(0);
            let key = Key::Order(no);
            let mut o: Order = env.storage().persistent().get(&key).unwrap();
            let n = o.qty.min(left);
            // The resting order gets its price, the new one the rest of the dollar.
            fill(env, id, &o.owner, other, p, n, o.by_ticket);
            fill(env, id, &who, side, 100 - p, n, by_ticket);
            if !by_ticket {
                spare += (price + p - 100) as i128 * CENT * n;
            }
            m.pairs += match (by_ticket, o.by_ticket) {
                (false, false) => n,
                (true, true) => -n,
                _ => 0,
            };
            left -= n;
            o.qty -= n;
            if o.qty == 0 {
                env.storage().persistent().remove(&key);
                l.remove(0);
            } else {
                save(env, &key, &o);
            }
            let yes_price = if side == Side::Yes { 100 - p } else { p };
            Traded { market: id, yes_price, qty: n }.publish(env);
        }
        set_level(env, &mut m, id, other, p, &l);
    }
    // Stakes may have taken the market above its cap; then only new pairs are refused.
    let before = market(env, id).pairs;
    ensure(env, m.pairs <= m.cap || m.pairs <= before, Error::CapReached);
    credit(env, &who, spare);
    let mut no = 0;
    if left > 0 {
        no = number(env, Key::Orders);
        let mut l = level(env, id, side, price);
        ensure(env, l.len() < LEVEL, Error::LevelFull);
        l.push_back(no);
        set_level(env, &mut m, id, side, price, &l);
        save(env, &Key::Order(no), &Order { owner: who, market: id, side, price, qty: left, by_ticket });
    }
    reprice(env, &mut m);
    save(env, &Key::Market(id), &m);
    no
}

pub fn cancel(env: &Env, no: u32) {
    let key = Key::Order(no);
    let o: Option<Order> = env.storage().persistent().get(&key);
    let o = o.unwrap_or_else(|| fail(env, Error::NoSuchOrder));
    let mut m = market(env, o.market);
    // Once a market is settled anyone may hand an order's money back.
    if m.result.is_none() {
        o.owner.require_auth();
    }
    let mut l = level(env, o.market, o.side, o.price);
    l.remove(l.first_index_of(no).unwrap());
    set_level(env, &mut m, o.market, o.side, o.price, &l);
    env.storage().persistent().remove(&key);
    if o.by_ticket {
        give(env, o.market, &o.owner, o.side.other(), o.qty);
    } else {
        credit(env, &o.owner, o.price as i128 * CENT * o.qty);
    }
    reprice(env, &mut m);
    save(env, &Key::Market(o.market), &m);
}
