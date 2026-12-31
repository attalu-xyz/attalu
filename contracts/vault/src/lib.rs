//! A shared vault that pays for a bet without showing which depositor paid.
//!
//! Every deposit is one note of ten dollars, a leaf H(secret, 0) in a Merkle tree. A
//! proof shows that some leaf belongs to the prover and reveals only the note's
//! nullifier H(secret, 1), so a note is spent once and nobody sees which one it was.
//! The money goes to a balance inside the market. Not audited.
#![no_std]
extern crate alloc;
use soroban_sdk::{
    Address, Bytes, BytesN, Env, IntoVal, Symbol, Val, Vec,
    auth::{ContractContext, InvokerContractAuthEntry, SubContractInvocation},
    contract, contractclient, contracterror, contractimpl, contracttype, panic_with_error, token, vec,
    xdr::ToXdr,
};
use verifier::params::DEPTH;

#[cfg(test)]
mod story;
#[cfg(test)]
mod test;

/// Ten dollars.
pub const NOTE: i128 = 100_000_000;
/// Leaves in one answer of `leaves`.
const PAGE: u32 = 100;
const TTL: u32 = 60 * 17_280;

/// Nine field elements below p, 4 bytes little endian each.
type Words = BytesN<36>;

#[contracttype]
pub enum Key {
    Token,
    Market,
    /// The roots of empty trees of height 0 to 31, one after the other.
    Empty,
    Tree,
    /// Every root there has been. The tree only grows, so an old root proves no leaf
    /// that is not in it today, and no flood of deposits can break a proof in flight.
    Root(Words),
    Leaf(u32),
    /// Leaves already in the tree.
    Known(Words),
    /// Nullifiers of spent notes. Persistent, so an archived one cannot be mistaken for
    /// an unused one: the network restores it with its value or fails the transaction,
    /// and never lets it be created again.
    Spent(Words),
}

#[contracttype]
#[derive(Clone)]
pub struct Tree {
    pub count: u32,
    pub root: Words,
    /// The last full left node at each height, waiting for its sibling.
    pub left: BytesN<{ 36 * DEPTH }>,
}

#[contracterror]
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
#[repr(u32)]
pub enum Error {
    BadInput = 1,
    /// Two notes with one secret share one nullifier, so the second could never be spent.
    LeafUsed = 2,
    UnknownRoot = 3,
    /// Made for another receiver, vault, network, campaign or side.
    WrongContext = 4,
    AlreadySpent = 5,
    BadProof = 6,
}

#[contractclient(name = "MarketClient")]
pub trait Market {
    fn deposit(env: Env, from: Address, to: Address, amount: i128);
}

struct Host<'a>(&'a Env);
impl verifier::Sha for Host<'_> {
    fn sha(&self, d: &[u8]) -> [u8; 32] {
        self.0.crypto().sha256(&Bytes::from_slice(self.0, d)).to_array()
    }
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
fn tree(env: &Env) -> Tree {
    env.storage().persistent().get(&Key::Tree).unwrap()
}
fn address(env: &Env, k: Key) -> Address {
    env.storage().instance().get(&k).unwrap()
}

#[contract]
pub struct Contract;

#[contractimpl]
impl Contract {
    pub fn __constructor(env: Env, token: Address, market: Address) {
        let (mut empty, mut node) = ([0; 36 * DEPTH], [0; 36]);
        for e in empty.as_chunks_mut::<36>().0 {
            *e = node;
            node = verifier::parent(&node, &node);
        }
        let s = env.storage().instance();
        s.set(&Key::Token, &token);
        s.set(&Key::Market, &market);
        s.set(&Key::Empty, &BytesN::from_array(&env, &empty));
        let (root, left) = (BytesN::from_array(&env, &node), BytesN::from_array(&env, &empty));
        save(&env, &Key::Tree, &Tree { count: 0, root, left });
    }

    /// Buys one note per leaf and returns the number of the first one. The contract
    /// cannot tell a leaf nobody can spend from a good one.
    pub fn deposit(env: Env, from: Address, leaves: Vec<BytesN<36>>) -> u32 {
        from.require_auth();
        ensure(&env, !leaves.is_empty(), Error::BadInput);
        let mut t = tree(&env);
        let first = t.count;
        let mut left = t.left.to_array();
        let left_at = left.as_chunks_mut::<36>().0;
        for leaf in leaves.iter() {
            let mut node = leaf.to_array();
            ensure(&env, verifier::canonical(&node), Error::BadInput);
            let known = Key::Known(leaf.clone());
            ensure(&env, !env.storage().persistent().has(&known), Error::LeafUsed);
            save(&env, &known, &());
            save(&env, &Key::Leaf(t.count), &leaf);
            let height = t.count.trailing_ones() as usize;
            for l in &left_at[..height] {
                node = verifier::parent(l, &node);
            }
            left_at[height] = node;
            t.count += 1;
        }
        let empty: BytesN<{ 36 * DEPTH }> = env.storage().instance().get(&Key::Empty).unwrap();
        let empty = empty.to_array();
        let mut node = [0; 36];
        for (h, e) in empty.as_chunks::<36>().0.iter().enumerate() {
            node = if t.count >> h & 1 == 1 {
                verifier::parent(&left_at[h], &node)
            } else {
                verifier::parent(&node, e)
            };
        }
        t.root = BytesN::from_array(&env, &node);
        t.left = BytesN::from_array(&env, &left);
        save(&env, &Key::Root(t.root.clone()), &());
        save(&env, &Key::Tree, &t);
        env.storage().instance().extend_ttl(TTL / 2, TTL);
        let amount = NOTE * leaves.len() as i128;
        token::Client::new(&env, &address(&env, Key::Token)).transfer(
            &from,
            env.current_contract_address(),
            &amount,
        );
        first
    }

    /// Moves one note into the balance of `to` in the market. Anyone may send it: the
    /// proof is made for `to` and works for nobody else.
    pub fn spend(env: Env, to: Address, publics: BytesN<116>, proof: Bytes) {
        let p = publics.to_array();
        let words = |at: usize| Words::from_array(&env, p[at..].first_chunk().unwrap());
        // root 0..36, nullifier 36..72, campaign 72..76, side 76..80, context 80..116.
        let (root, spent, context) = (Key::Root(words(0)), Key::Spent(words(36)), words(80));
        let fixed = p[72..80] == [1, 0, 0, 0, 0, 0, 0, 0];
        ensure(&env, fixed && context == Self::context(env.clone(), to.clone()), Error::WrongContext);
        ensure(&env, env.storage().persistent().has(&root), Error::UnknownRoot);
        ensure(&env, !env.storage().persistent().has(&spent), Error::AlreadySpent);
        // It refuses words not below p, so a nullifier has only one encoding.
        ensure(&env, verifier::verify(&Host(&env), &p, &proof.to_alloc_vec()), Error::BadProof);
        save(&env, &spent, &());

        let (this, market) = (env.current_contract_address(), address(&env, Key::Market));
        // The market takes the money from this contract, one call deeper.
        env.authorize_as_current_contract(vec![
            &env,
            InvokerContractAuthEntry::Contract(SubContractInvocation {
                context: ContractContext {
                    contract: address(&env, Key::Token),
                    fn_name: Symbol::new(&env, "transfer"),
                    args: (&this, &market, NOTE).into_val(&env),
                },
                sub_invocations: vec![&env],
            }),
        ]);
        MarketClient::new(&env, &market).deposit(&this, &to, &NOTE);
    }

    pub fn count(env: Env) -> u32 {
        tree(&env).count
    }
    /// Up to 100 leaves starting at number `from`, to rebuild the tree with.
    pub fn leaves(env: Env, from: u32, limit: u32) -> Vec<BytesN<36>> {
        let end = tree(&env).count.min(from.saturating_add(limit.min(PAGE)));
        let mut out = Vec::new(&env);
        for i in from..end {
            out.push_back(env.storage().persistent().get(&Key::Leaf(i)).unwrap());
        }
        out
    }
    pub fn root(env: Env) -> BytesN<36> {
        tree(&env).root
    }
    pub fn spent(env: Env, nullifier: BytesN<36>) -> bool {
        env.storage().persistent().has(&Key::Spent(nullifier))
    }
    /// The words a proof for `to` must carry: SHA-256 of network, vault and receiver.
    pub fn context(env: Env, to: Address) -> BytesN<36> {
        let id = (env.ledger().network_id(), env.current_contract_address(), to).to_xdr(&env);
        let h = env.crypto().sha256(&id).to_array();
        // Words must be below p, just under 2^31. Each of the first eight keeps the low
        // 30 bits of 4 bytes of the hash, the ninth collects the 8·2 bits cut off. No bit
        // is lost, so two receivers share a context only if SHA-256 collides.
        let mut w = [0; 36];
        w[..32].copy_from_slice(&h);
        for i in 0..8 {
            w[4 * i + 3] &= 0x3f;
            w[32 + i / 4] |= h[4 * i + 3] >> 6 << (2 * (i % 4));
        }
        BytesN::from_array(&env, &w)
    }
}
