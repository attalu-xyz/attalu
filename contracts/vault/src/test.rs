extern crate std;
use crate::*;
use prover::Words as W;
use soroban_sdk::testutils::{Address as _, EnvTestConfig, Ledger};
use std::{format, println, vec::Vec as V};

const MONEY: i128 = 1000 * NOTE;
type Proof = ([u8; 116], V<u8>);

pub struct T {
    pub env: Env,
    pub market: market::ContractClient<'static>,
    vault: ContractClient<'static>,
    pub usdc: token::Client<'static>,
    pub a: Address,
    pub b: Address,
}
pub fn setup(wasm: Option<[&[u8]; 2]>) -> T {
    let mut env = Env::default();
    env.set_config(EnvTestConfig { capture_snapshot_at_drop: false });
    env.mock_all_auths();
    env.ledger().set_timestamp(1_000_000);
    let asset = env.register_stellar_asset_contract_v2(Address::generate(&env)).address();
    let (market, vault);
    if let Some([m, v]) = wasm {
        market = env.register(m, (asset.clone(), Address::generate(&env)));
        vault = env.register(v, (asset.clone(), market.clone()));
    } else {
        market = env.register(market::Contract, (asset.clone(), Address::generate(&env)));
        vault = env.register(Contract, (asset.clone(), market.clone()));
    }
    let (a, b) = (Address::generate(&env), Address::generate(&env));
    token::StellarAssetClient::new(&env, &asset).mint(&a, &MONEY);
    T {
        market: market::ContractClient::new(&env, &market),
        vault: ContractClient::new(&env, &vault),
        usdc: token::Client::new(&env, &asset),
        env,
        a,
        b,
    }
}
fn sk(n: u32) -> [u8; 24] {
    let mut s = [0x5a; 24];
    s[..4].copy_from_slice(&n.to_le_bytes());
    s
}
impl T {
    fn words(&self, leaves: &[W]) -> Vec<BytesN<36>> {
        Vec::from_iter(&self.env, leaves.iter().map(|l| BytesN::from_array(&self.env, l)))
    }
    pub fn deposit(&self, secrets: &[u32]) -> u32 {
        let leaves: V<W> = secrets.iter().map(|&n| prover::leaf(&sk(n))).collect();
        self.vault.deposit(&self.a, &self.words(&leaves))
    }
    /// Proves note `index` for `to` as a client does: from the leaves the contract gives.
    pub fn prove(&self, secret: u32, index: u32, to: &Address) -> Proof {
        let mut leaves = V::<W>::new();
        while leaves.len() < self.vault.count() as usize {
            leaves.extend(self.vault.leaves(&(leaves.len() as u32), &u32::MAX).iter().map(|l| l.to_array()));
        }
        let (siblings, root) = path(&leaves, index as usize);
        assert_eq!(root, self.vault.root().to_array());
        prover::prove(&sk(secret), index, &siblings, &self.vault.context(to).to_array()).unwrap()
    }
    pub fn spend(&self, to: &Address, (publics, proof): &Proof) -> Result<(), Error> {
        let (p, q) = (BytesN::from_array(&self.env, publics), Bytes::from_slice(&self.env, proof));
        match self.vault.try_spend(to, &p, &q) {
            Ok(r) => Ok(r.unwrap()),
            Err(e) => Err(Error::try_from(e.expect("a contract error")).expect("one of the vault's errors")),
        }
    }
    fn bets(&self, who: &Address) -> i128 {
        self.market.holdings(who, &0).1
    }
}
/// The siblings of a leaf and the root, by the prover's own hash.
fn path(leaves: &[W], mut index: usize) -> (V<W>, W) {
    let (mut row, mut empty, mut siblings) = (leaves.to_vec(), [0; 36], V::new());
    for _ in 0..prover::DEPTH {
        row.resize(row.len().max(1).next_multiple_of(2), empty);
        siblings.push(*row.get(index ^ 1).unwrap_or(&empty));
        row = row.chunks(2).map(|p| prover::parent(&p[0], &p[1]).unwrap()).collect();
        empty = prover::parent(&empty, &empty).unwrap();
        index /= 2;
    }
    (siblings, row[0])
}

#[test]
fn the_tree_is_the_provers_tree() {
    let t = setup(None);
    assert_eq!(t.vault.root().to_array(), path(&[], 0).1);
    let mut all: V<W> = V::new();
    for n in [1, 1, 2, 5, 3, 4, 1, 5, 5, 5, 1, 2] {
        // Any words below p are a leaf.
        let new: V<W> = (0..n).map(|i| prover::nullifier(&sk(900 + all.len() as u32 + i))).collect();
        assert_eq!(t.vault.deposit(&t.a, &t.words(&new)), all.len() as u32);
        all.extend(new);
        assert_eq!(t.vault.root().to_array(), path(&all, 0).1, "{} leaves", all.len());
    }
    assert_eq!((t.vault.count(), all.len()), (35, 35));
    assert_eq!(t.vault.leaves(&0, &100), t.words(&all));
    assert_eq!(t.vault.leaves(&33, &100), t.words(&all[33..]));
    assert_eq!(t.vault.leaves(&3, &2), t.words(&all[3..5]));
    assert!(t.vault.leaves(&35, &1).is_empty() && t.vault.leaves(&u32::MAX, &u32::MAX).is_empty());
    assert_eq!(t.usdc.balance(&t.vault.address), 35 * NOTE);
}

#[test]
fn the_hash_agrees_at_the_edges() {
    let top: W = core::array::from_fn(|i| (verifier::P as u32 - 1).to_le_bytes()[i % 4]);
    let mut row = std::vec![[0; 36], top, prover::leaf(&sk(1))];
    for i in 0..200 {
        let (l, r) = (row[i], row[(i * 7 + 1) % row.len()]);
        let p = prover::parent(&l, &r).unwrap();
        assert!(verifier::canonical(&p) && verifier::parent(&l, &r) == p);
        row.push(p);
    }
}

#[test]
fn a_note_pays_for_a_bet() {
    let t = setup(None);
    t.deposit(&[1, 2, 3]);
    let proof = t.prove(2, 1, &t.b);
    let nullifier = BytesN::from_array(&t.env, &prover::nullifier(&sk(2)));
    assert!(!t.vault.spent(&nullifier));
    // Nobody signs: a stranger can send the transaction.
    t.env.set_auths(&[]);
    assert_eq!(t.spend(&t.b, &proof), Ok(()));
    t.env.mock_all_auths();
    assert!(t.vault.spent(&nullifier));
    assert_eq!((t.bets(&t.b), t.usdc.balance(&t.vault.address)), (NOTE, 2 * NOTE));
    // `b` never held a token and still bids.
    let text = |s| soroban_sdk::String::from_str(&t.env, s);
    let id = t.market.open(&t.a, &text("Will it rain?"), &text("YES if any rain is reported."), &text("weather.example"), &2_000_000);
    let order = t.market.bid(&t.b, &id, &market::Side::Yes, &40, &25, &false).order;
    assert_eq!((t.market.get_order(&order).unwrap().owner, t.bets(&t.b)), (t.b.clone(), 0));

    assert_eq!(t.spend(&t.b, &proof), Err(Error::AlreadySpent));
    // A new proof of the same note, for somebody else and after more deposits.
    t.deposit(&[4]);
    assert_eq!(t.spend(&t.a, &t.prove(2, 1, &t.a)), Err(Error::AlreadySpent));
    // Long after the entries' rent ran out.
    t.env.ledger().set_sequence_number(t.env.ledger().sequence() + 3 * TTL);
    assert!(t.vault.spent(&nullifier));
    assert_eq!(t.spend(&t.b, &proof), Err(Error::AlreadySpent));
    // The other notes still work.
    assert_eq!(t.spend(&t.b, &t.prove(4, 3, &t.b)), Ok(()));
    assert_eq!((t.bets(&t.b), t.usdc.balance(&t.vault.address)), (NOTE, 2 * NOTE));
}

#[test]
fn a_proof_works_only_as_it_was_made() {
    let t = setup(None);
    t.deposit(&[1, 2]);
    let good = t.prove(1, 0, &t.b);
    // For somebody else, as it is and with their context written over it.
    assert_eq!(t.spend(&t.a, &good), Err(Error::WrongContext));
    let mut stolen = good.clone();
    stolen.0[80..].copy_from_slice(&t.vault.context(&t.a).to_array());
    assert_eq!(t.spend(&t.a, &stolen), Err(Error::BadProof));
    // Every public word, by one bit and by p, which is the same number.
    for i in 0..29 {
        let at = 4 * i..4 * i + 4;
        let word = u32::from_le_bytes(good.0[at.clone()].try_into().unwrap());
        for changed in [word ^ 1, word + verifier::P as u32] {
            let mut p = good.clone();
            p.0[at.clone()].copy_from_slice(&changed.to_le_bytes());
            let e = [Error::UnknownRoot, Error::BadProof, Error::WrongContext][(i >= 9) as usize + (i >= 18) as usize];
            assert_eq!(t.spend(&t.b, &p), Err(e), "word {i}");
        }
    }
    for i in (0..good.1.len()).step_by(997) {
        let mut p = good.clone();
        p.1[i] ^= 0x10;
        assert_eq!(t.spend(&t.b, &p), Err(Error::BadProof), "byte {i}");
    }
    assert_eq!(t.spend(&t.b, &(good.0, V::new())), Err(Error::BadProof));
    // None of these spent the note or moved money.
    assert_eq!((t.bets(&t.a), t.bets(&t.b)), (0, 0));
    assert_eq!(t.spend(&t.b, &good), Ok(()));
}

#[test]
fn a_proof_is_for_one_vault() {
    let t = setup(None);
    let other = t.env.register(Contract, (t.usdc.address.clone(), t.market.address.clone()));
    let other = ContractClient::new(&t.env, &other);
    t.deposit(&[1]);
    other.deposit(&t.a, &t.words(&[prover::leaf(&sk(1))]));
    assert_eq!(other.root(), t.vault.root());
    let (publics, proof) = t.prove(1, 0, &t.b);
    let r = other.try_spend(&t.b, &BytesN::from_array(&t.env, &publics), &Bytes::from_slice(&t.env, &proof));
    assert_eq!(r, Err(Ok(Error::WrongContext.into())));
}

#[test]
fn only_roots_of_this_tree_count() {
    let t = setup(None);
    t.deposit(&[1]);
    // An honest proof in a tree of the forger's own.
    let (siblings, _) = path(&[prover::leaf(&sk(7))], 0);
    let forged = prover::prove(&sk(7), 0, &siblings, &t.vault.context(&t.b).to_array()).unwrap();
    assert_eq!(t.spend(&t.b, &forged), Err(Error::UnknownRoot));
    // Under the vault's root it is no proof.
    let mut p = forged;
    p.0[..36].copy_from_slice(&t.vault.root().to_array());
    assert_eq!(t.spend(&t.b, &p), Err(Error::BadProof));
    // A proof in flight survives any number of deposits.
    let old = t.prove(1, 0, &t.b);
    for n in 0..30 {
        t.deposit(&[100 + n]);
    }
    assert_eq!(t.spend(&t.b, &old), Ok(()));
}

#[test]
fn bad_deposits_are_refused() {
    let t = setup(None);
    let one = prover::leaf(&sk(1));
    let fails = |leaves: &[W], e: Error| {
        assert_eq!(t.vault.try_deposit(&t.a, &t.words(leaves)), Err(Ok(e.into())));
    };
    fails(&[], Error::BadInput);
    // One number has one encoding: p + 1 is 1.
    let mut big = one;
    big[32..].copy_from_slice(&(verifier::P as u32).to_le_bytes());
    fails(&[big], Error::BadInput);
    fails(&[one, one], Error::LeafUsed);
    t.deposit(&[1]);
    fails(&[one], Error::LeafUsed);
    fails(&[prover::leaf(&sk(2)), one], Error::LeafUsed);
    assert_eq!((t.vault.count(), t.usdc.balance(&t.a)), (1, MONEY - NOTE));
    t.env.set_auths(&[]);
    assert!(t.vault.try_deposit(&t.a, &t.words(&[prover::leaf(&sk(2))])).is_err());
}

#[test]
fn a_context_keeps_every_bit_of_the_hash() {
    let t = setup(None);
    let w = t.vault.context(&t.b).to_array();
    let id = (t.env.ledger().network_id(), &t.vault.address, &t.b).to_xdr(&t.env);
    let word = |i: usize| u32::from_le_bytes(w[4 * i..4 * i + 4].try_into().unwrap());
    let hash: V<u8> = (0..8).flat_map(|i| (word(i) | (word(8) >> (2 * i)) << 30).to_le_bytes()).collect();
    assert_eq!(hash, t.env.crypto().sha256(&id).to_array());
    assert!((0..8).all(|i| word(i) < 1 << 30) && word(8) < 1 << 16);
    let before = t.vault.context(&t.b);
    t.env.ledger().set_network_id([9; 32]);
    assert_ne!(before, t.vault.context(&t.b));
}

/// The real wasm under the network's limits: `cargo test -p vault -- --ignored --nocapture`.
#[test]
#[ignore = "build both wasm files first"]
fn costs() {
    let [m, v] = ["market", "vault"].map(|n| {
        let dir = env!("CARGO_MANIFEST_DIR");
        std::fs::read(format!("{dir}/../../target/wasm32v1-none/release/{n}.wasm")).unwrap()
    });
    println!("vault.wasm {} bytes", v.len());
    let t = setup(Some([&m, &v]));
    let show = |what: &str| {
        let r = t.env.cost_estimate().resources();
        println!(
            "{what}: {:.1}M cpu, {:.1} MiB, {} reads + {} writes, {} bytes written",
            r.instructions as f64 / 1e6,
            r.mem_bytes as f64 / 1048576.,
            r.memory_read_entries + r.disk_read_entries,
            r.write_entries,
            r.write_bytes
        );
    };
    t.deposit(&[1]);
    show("deposit of 1");
    t.deposit(&[2, 3, 4, 5, 6]);
    show("deposit of 5");
    // The most the app puts in one deposit, MOST_NOTES in web/src/vault/vault.ts.
    t.deposit(&(7..97).collect::<V<_>>());
    show("deposit of 90");
    t.deposit(&(97..107).collect::<V<_>>());
    assert_eq!(t.vault.leaves(&0, &u32::MAX).len(), PAGE);
    show("100 leaves read");
    let (proof, later) = (t.prove(3, 2, &t.b), t.prove(4, 3, &t.b));
    t.env.set_auths(&[]);
    assert_eq!(t.spend(&t.b, &proof), Ok(()));
    show(&format!("spend with a proof of {} bytes", proof.1.len()));
    assert_eq!((t.bets(&t.b), t.spend(&t.b, &proof)), (NOTE, Err(Error::AlreadySpent)));
    // Every entry it reads has to come back from the archive first.
    t.env.ledger().set_sequence_number(t.env.ledger().sequence() + 3 * TTL);
    assert_eq!(t.spend(&t.b, &later), Ok(()));
    show("spend once everything is archived");
}
