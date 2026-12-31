//! One market from opening to payout, with a private bettor and a liar.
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

/// Everybody's profit in dollars: Phu, Binh, An, Hoa, Minh. NO is the truth.
fn play(crowd_shows_up: bool) -> [f64; 5] {
    let t: T = setup(None);
    let (m, text) = (&t.market, |s| String::from_str(&t.env, s));
    let day = |n: u64| t.env.ledger().set_timestamp(1_000_000 + n * DAY);
    let person = || {
        let p = Address::generate(&t.env);
        StellarAssetClient::new(&t.env, &t.usdc.address).mint(&p, &(1000 * ONE));
        p
    };
    let (lan, phu, binh, hoa, minh) = (person(), person(), person(), person(), person());
    // `a` is An's known wallet and `b` a fresh one nobody can tie to An.
    let (an, hidden) = (&t.a, &t.b);
    let start = t.usdc.balance(an);

    let id = m.open(
        &lan,
        &text("Will project X be funded in the next round?"),
        &text("YES if X is on the official list by the end of 1 February. Otherwise NO, also if the round is cancelled."),
        &text("official-list.example"),
        &(1_000_000 + 10 * DAY),
        &DAY,
    );
    println!("day 0   Lan opens the market. Answers are accepted from day 10.");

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
    let back = |who: &Address, side: Side, qty: i128| assert_eq!(m.back(who, &id, &side, &qty, &true), qty);
    let round = || m.get_claim(&id).unwrap().round;
    back(&phu, Yes, 20);
    println!("day 10  Phu lies: YES, staking 20 NO.");
    back(hidden, No, 10);
    back(&hoa, No, 10);
    back(&minh, No, 20);
    assert_eq!(round(), 2);
    println!("        NO needs 40: An 10, Hoa 10 and Minh, who is new, 20.");
    back(&phu, Yes, 80);
    println!("        Phu goes on: 80 more.");
    back(&hoa, No, 60);
    if crowd_shows_up {
        back(&minh, No, 100);
        println!("        NO needs 160: Hoa 60, Minh 100. Phu would need 320 and stops.");
    } else {
        println!("        NO needs 160: Hoa 60, and nobody else comes.");
    }
    assert_eq!(round(), 3 + crowd_shows_up as u32);
    day(13);
    let result = m.settle(&id);
    println!("day 13  Settled: {result:?}");

    let gain = |wallets: &[&Address], start: i128| {
        for w in wallets {
            m.claim(w, &id);
            m.withdraw(w);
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
        gain(&[&minh], all),
    ];
    for (who, g) in ["Phu", "Binh", "An", "Hoa", "Minh"].iter().zip(gains) {
        println!("        {who:<5}{g:>+8.2}");
    }
    assert_eq!(t.usdc.balance(&m.address), 0);
    gains
}

#[test]
fn story_the_crowd_stops_the_liar() {
    assert_eq!(play(true), [-280., -57., 50., 227., 60.]);
}

#[test]
fn story_the_crowd_does_not_come() {
    assert_eq!(play(false), [160., -57., -40., -43., -20.]);
}
