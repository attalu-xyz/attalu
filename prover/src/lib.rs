//! The zero-knowledge prover for one fixed statement, the one `verifier` checks:
//! "I know a secret whose leaf is in the tree with this root, and this is its
//! nullifier", bound to a context. Research code, not audited.
//!
//! The README has an example, the byte formats and the limits.
//!
//! `circuit` makes the witness, `masks` the randomness, `protocol` the proof;
//! the argument that the proof hides the secret is in `protocol`.
#![forbid(unsafe_code)]
mod circuit;
mod commit;
mod field;
mod masks;
mod protocol;
#[cfg(test)]
mod test;
mod transcript;
/// Runs the README's example as a test.
#[cfg(doctest)]
#[doc = include_str!("../README.md")]
struct Readme;

use field::F;
use masks::{Masks, Rng};
use p3_field::PrimeCharacteristicRing;
use transcript::Transcript;
use verifier::params::{LOGW, PUBLICS, TAG_LEAF, TAG_NF};

/// Nine field elements, 4 bytes little endian each: a leaf, a nullifier, a tree node or a
/// context. Canonical if each is below p = 2130706433.
pub type Words = [u8; 36];
/// Levels of the tree, and siblings in a path.
pub const DEPTH: usize = verifier::params::DEPTH;
const CAMPAIGN: u32 = 1;
const SIDE: u32 = 0;

/// Words of any 32-bit value, each reduced.
fn elements<const N: usize>(b: &[u8]) -> [F; N] {
    let words = b.as_chunks().0;
    std::array::from_fn(|i| F::new(u32::from_le_bytes(words[i])))
}
fn bytes(v: &[F]) -> Vec<u8> {
    v.iter().flat_map(|x| field::bytes(*x)).collect()
}
fn digest(sk: &[u8; 24], last: u32, tag: &[i32; 8]) -> Words {
    let d = circuit::hash(&elements(sk), last, tag);
    bytes(&d).try_into().expect("nine words")
}
fn check(what: &str, w: &Words) -> Result<(), String> {
    match verifier::canonical(w) {
        true => Ok(()),
        false => Err(format!("{what} has a word that is not below p")),
    }
}

/// The leaf of a secret, which a deposit puts into the tree. The secret is 24 random
/// bytes, read as six words and each reduced mod p.
pub fn leaf(sk: &[u8; 24]) -> Words {
    digest(sk, SIDE, &TAG_LEAF)
}
/// The nullifier of a secret, which the vault records so that a note is spent once. Nobody
/// without the secret can tell which leaf it belongs to, as far as the hash hides its input.
pub fn nullifier(sk: &[u8; 24]) -> Words {
    digest(sk, CAMPAIGN, &TAG_NF)
}
/// The node above two nodes, hashed as the vault does it. An empty leaf is all zeros.
///
/// # Errors
/// If a word is not below p.
pub fn parent(left: &Words, right: &Words) -> Result<Words, String> {
    check("left", left)?;
    check("right", right)?;
    Ok(verifier::parent(left, right))
}

/// The statement's public words, and the variables and rows that satisfy it.
struct Witness {
    publics: [F; PUBLICS],
    z: Vec<F>,
    rows: [Vec<F>; 3],
}
fn witness(sk: &[u8; 24], index: u32, siblings: &[Words], ctx: &Words) -> Result<Witness, String> {
    if siblings.len() != DEPTH {
        return Err(format!("{} siblings instead of {DEPTH}", siblings.len()));
    }
    siblings.iter().try_for_each(|s| check("a sibling", s))?;
    check("ctx", ctx)?;
    let mut z = vec![F::ZERO; 1 << LOGW];
    z[..6].copy_from_slice(&elements::<6>(sk));
    z[circuit::SIBLINGS..circuit::BITS]
        .copy_from_slice(&elements::<{ 9 * DEPTH }>(siblings.as_flattened()));
    for l in 0..DEPTH {
        z[circuit::BITS + l] = F::new(index >> l & 1);
    }
    let mut publics = [F::ZERO; PUBLICS];
    publics[18] = F::new(CAMPAIGN);
    publics[19] = F::new(SIDE);
    publics[20..].copy_from_slice(&elements::<9>(ctx));
    let rows = circuit::rows(&mut z, &mut publics, true);
    Ok(Witness { publics, z, rows })
}

/// Proves membership of the secret's leaf at `index`, whose `siblings` go from the leaf
/// up. Returns the public words (root, nullifier, campaign, side, ctx) and the proof.
///
/// The root is computed from the path: a wrong `index` or sibling gives a valid proof for
/// another root, so compare the first 36 bytes with the root you expect.
///
/// # Errors
/// If there are not [`DEPTH`] siblings, a word is not below p, or the system has no
/// randomness. Two further ones have a negligible probability; calling again draws new masks.
pub fn prove(
    sk: &[u8; 24],
    index: u32,
    siblings: &[Words],
    ctx: &Words,
) -> Result<([u8; 116], Vec<u8>), String> {
    let w = witness(sk, index, siblings, ctx)?;
    let publics: [u8; 116] = bytes(&w.publics).try_into().expect("29 words");
    let mut system = [0; 32];
    getrandom::fill(&mut system).map_err(|e| format!("no system randomness: {e}"))?;
    let secret = &w.z[..circuit::BITS + DEPTH];
    let masks = Masks::draw(&mut Rng::new(&system, secret, &publics));
    let mut t = Transcript::new(&publics);
    protocol::prove(&w.z, w.rows, &w.publics, &masks, &mut t)?;
    Ok((publics, t.proof))
}
