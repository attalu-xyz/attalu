use crate::*;

/// Orders one bid may meet, orders of one kind that one price may hold, and open
/// orders of one person in one market. A bid that would meet more gets the rest back.
const FILLS: u32 = 10;
/// shortcut: a full level turns bids away, so many tiny orders can block one cent; add a minimum size if it happens.
const LEVEL: u32 = 50;
const MINE: u32 = 50;

/// The orders of one side, price and kind, oldest first.
#[contracttype]
pub struct Level {
    /// Tickets they want together, so that the book is read without them.
    qty: i128,
    orders: Vec<u32>,
}

fn bits(m: &mut Market, s: Side, by_ticket: bool) -> &mut u128 {
    match (s, by_ticket) {
        (Side::Yes, false) => &mut m.yes_cash,
        (Side::Yes, true) => &mut m.yes_tickets,
        (Side::No, false) => &mut m.no_cash,
        (Side::No, true) => &mut m.no_tickets,
    }
}
/// The highest bid, or 0.
fn best(bits: u128) -> u32 {
    127 - bits.leading_zeros().min(127)
}
fn level(env: &Env, id: u32, side: Side, price: u32, by_ticket: bool) -> Level {
    let l = env.storage().persistent().get(&Key::Level(id, side, price, by_ticket));
    l.unwrap_or(Level { qty: 0, orders: Vec::new(env) })
}
fn set_level(env: &Env, m: &mut Market, id: u32, side: Side, price: u32, by_ticket: bool, l: &Level) {
    let k = Key::Level(id, side, price, by_ticket);
    if l.orders.is_empty() {
        env.storage().persistent().remove(&k);
        *bits(m, side, by_ticket) &= !(1 << price);
    } else {
        save(env, &k, l);
        *bits(m, side, by_ticket) |= 1 << price;
    }
}
fn mine(env: &Env, id: u32, who: &Address) -> Vec<u32> {
    env.storage().persistent().get(&Key::Mine(id, who.clone())).unwrap_or(Vec::new(env))
}
/// Deletes an order, but not from its level.
fn delete(env: &Env, no: u32, o: &Order) {
    env.storage().persistent().remove(&Key::Order(no));
    let (key, mut l) = (Key::Mine(o.market, o.owner.clone()), mine(env, o.market, &o.owner));
    l.remove(l.first_index_of(no).unwrap());
    if l.is_empty() {
        env.storage().persistent().remove(&key);
    } else {
        save(env, &key, &l);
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

pub fn bid(env: &Env, who: Address, id: u32, side: Side, price: u32, qty: i128, by_ticket: bool) -> Placed {
    let mut m = market(env, id);
    ensure(env, m.result.is_none(), Error::Settled);
    ensure(env, (1..=99).contains(&price) && (1..=1_000_000).contains(&qty), Error::BadInput);
    let (other, mut left, mut fills) = (side.other(), qty, 0);
    if by_ticket {
        give(env, id, &who, other, -qty);
    } else {
        charge(env, &who, price as i128 * CENT * qty);
    }
    // From the opening on no new pairs are made, so cash passes resting cash by.
    let meets_cash = by_ticket || env.ledger().timestamp() < m.opens;
    let (mut spare, mut unfilled) = (0, 0);
    while left > 0 {
        let cash = if meets_cash { best(m.cash(other)) } else { 0 };
        let p = best(m.tickets(other)).max(cash);
        if p + price < 100 {
            break;
        }
        // The rest would still cross the book, so it cannot wait in it either.
        if fills == FILLS {
            (unfilled, left) = (left, 0);
            if by_ticket {
                give(env, id, &who, other, unfilled);
            } else {
                spare += price as i128 * CENT * unfilled;
            }
            break;
        }
        fills += 1;
        // At one price the oldest order goes first, whatever it is paid with.
        let first = |by_ticket| level(env, id, other, p, by_ticket).orders.first();
        let tickets = p != cash || first(true).is_some_and(|t| Some(t) < first(false));
        let mut l = level(env, id, other, p, tickets);
        let no = l.orders.get_unchecked(0);
        let mut o: Order = env.storage().persistent().get(&Key::Order(no)).unwrap();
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
        l.qty -= n;
        if o.qty == 0 {
            delete(env, no, &o);
            l.orders.remove(0);
        } else {
            save(env, &Key::Order(no), &o);
        }
        set_level(env, &mut m, id, other, p, tickets, &l);
        let yes_price = if side == Side::Yes { 100 - p } else { p };
        Traded { market: id, yes_price, qty: n }.publish(env);
    }
    credit(env, &who, spare);
    let mut no = 0;
    if left > 0 {
        no = number(env, Key::Orders);
        let (mut l, mut mine) = (level(env, id, side, price, by_ticket), mine(env, id, &who));
        ensure(env, l.orders.len() < LEVEL, Error::LevelFull);
        ensure(env, mine.len() < MINE, Error::TooManyOrders);
        l.qty += left;
        l.orders.push_back(no);
        mine.push_back(no);
        set_level(env, &mut m, id, side, price, by_ticket, &l);
        save(env, &Key::Mine(id, who.clone()), &mine);
        save(env, &Key::Order(no), &Order { owner: who, market: id, side, price, qty: left, by_ticket });
    }
    save(env, &Key::Market(id), &m);
    Placed { order: no, unfilled }
}

pub fn cancel(env: &Env, no: u32) {
    let o: Option<Order> = env.storage().persistent().get(&Key::Order(no));
    let o = o.unwrap_or_else(|| fail(env, Error::NoSuchOrder));
    let mut m = market(env, o.market);
    // Once a market is settled anyone may hand an order's money back.
    if m.result.is_none() {
        o.owner.require_auth();
    }
    let mut l = level(env, o.market, o.side, o.price, o.by_ticket);
    l.qty -= o.qty;
    l.orders.remove(l.orders.first_index_of(no).unwrap());
    set_level(env, &mut m, o.market, o.side, o.price, o.by_ticket, &l);
    delete(env, no, &o);
    if o.by_ticket {
        give(env, o.market, &o.owner, o.side.other(), o.qty);
    } else {
        credit(env, &o.owner, o.price as i128 * CENT * o.qty);
    }
    save(env, &Key::Market(o.market), &m);
}

/// The bids for one side, best price first.
pub fn rows(env: &Env, id: u32, side: Side) -> Vec<Row> {
    let m = market(env, id);
    let mut out = Vec::new(env);
    for price in (1..100).rev() {
        // Reads only the levels that exist.
        let qty = |bits: u128, by_ticket| {
            if bits >> price & 1 == 1 { level(env, id, side, price, by_ticket).qty } else { 0 }
        };
        let row = Row { price, cash: qty(m.cash(side), false), tickets: qty(m.tickets(side), true) };
        if row.cash + row.tickets > 0 {
            out.push_back(row);
        }
    }
    out
}
pub fn orders(env: &Env, who: Address, id: u32) -> Vec<(u32, Order)> {
    let mut out = Vec::new(env);
    for no in mine(env, id, &who) {
        out.push_back((no, env.storage().persistent().get(&Key::Order(no)).unwrap()));
    }
    out
}
