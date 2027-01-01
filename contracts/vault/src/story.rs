//! One market from opening to payout, with a private bettor.
//! `cargo test -p vault story -- --nocapture --test-threads 1` tells it.
extern crate std;
use crate::test::{T, setup};
use market::Side::{self, No, Yes};
use soroban_sdk::{
    Address, String,
    testutils::{Address as _, Ledger},
    token::StellarAssetClient,
};
use std::println;

const DAY: u64 = 86_400;
const ONE: i128 = 10_000_000;

fn dollars(x: i128) -> f64 {
    x as f64 / ONE as f64
}

#[test]
fn story() {
    let t: T = setup(None);
    let (m, text) = (&t.market, |s| String::from_str(&t.env, s));
    let day = |n: u64| t.env.ledger().set_timestamp(1_000_000 + n * DAY);
    let person = || {
        let p = Address::generate(&t.env);
        StellarAssetClient::new(&t.env, &t.usdc.address).mint(&p, &(1000 * ONE));
        p
    };
    let (lan, phu, binh, hoa) = (person(), person(), person(), person());
    // `a` is An's known wallet and `b` a fresh one nobody can tie to An.
    let (an, hidden) = (&t.a, &t.b);
    let start = t.usdc.balance(an);

    let id = m.open(
        &lan,
        &text("Will project X be funded in the next round?"),
        &text("YES if X is on the official list by the end of 1 February. Otherwise NO, also if the round is cancelled."),
        &text("official-list.example"),
        &(1_000_000 + 10 * DAY),
    );
    println!("day 0   Lan opens the market. The answer may be known from day 10.");

    let first = t.deposit(&[1, 2, 3, 4]);
    t.deposit(&[5, 6, 7, 8, 9, 10]);
    for n in 0..4 {
        t.spend(hidden, &t.prove(1 + n, first + n, hidden)).unwrap();
    }
    println!("day 1   An puts $40 in the vault; a fresh wallet gets it with 4 proofs.");

    let bid = |who: &Address, side: Side, price: u32, qty: i128| m.bid(who, &id, &side, &price, &qty, &false);
    day(2);
    bid(&phu, Yes, 60, 300);
    bid(&binh, Yes, 60, 100);
    bid(&hoa, No, 40, 325);
    bid(hidden, No, 40, 75);
    assert_eq!(m.get_market(&id).pairs, 400);
    println!("day 2   YES at $0.60: Phu 300, Binh 100. NO at $0.40: Hoa 325, An's hidden wallet 75.");

    day(9);
    bid(&hoa, Yes, 3, 100);
    m.bid(&binh, &id, &No, &97, &100, &true);
    m.merge(&hoa, &id, &100);
    println!("day 9   The list is out without X. Binh gives up and sells 100 YES to Hoa at $0.03.");
    println!("        Hoa joins them with 100 NO and has $100 at once.");

    day(10);
    let late = bid(&binh, Yes, 90, 5).order;
    m.bid(&phu, &id, &No, &10, &5, &true);
    assert_eq!((m.get_order(&late), m.get_market(&id).pairs), (None, 300));
    println!("day 10  Betting makes no new tickets any more. Binh buys 5 YES at $0.90 from Phu.");
    day(11);
    m.resolve(&id, &No);
    println!("day 11  The admin resolves the market: NO.");

    let gain = |wallets: &[&Address], start: i128| {
        for w in wallets {
            m.claim(w, &id);
            m.withdraw(w, w);
        }
        dollars(wallets.iter().map(|w| t.usdc.balance(w)).sum::<i128>() - start)
    };
    let all = 1000 * ONE;
    let gains = [
        gain(&[&phu], all),
        gain(&[&binh], all),
        // The six other notes in the vault are An's too in this test.
        gain(&[an, hidden], start - 6 * crate::NOTE),
        gain(&[&hoa], all),
    ];
    for (who, g) in ["Phu", "Binh", "An", "Hoa"].iter().zip(gains) {
        println!("        {who:<5}{g:>+8.2}");
    }
    assert_eq!(gains, [-175.5, -61.5, 45., 192.]);
    assert_eq!(t.usdc.balance(&m.address), 0);
}
