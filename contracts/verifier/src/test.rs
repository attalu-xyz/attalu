//! Overflow checks are on here and off in the contract.
extern crate std;
use crate::*;
use sha2::Digest;
use std::println;

struct Host;
impl Sha for Host {
    fn sha(&self, d: &[u8]) -> [u8; 32] {
        sha2::Sha256::digest(d).into()
    }
}
/// The same circuit at campaign 7, side 1.
const PROOF: &[u8] = include_bytes!("../testdata/proof.bin");
const PUBLICS: &[u8] = include_bytes!("../testdata/publics.bin");

fn ok(publics: &[u8], proof: &[u8]) -> bool {
    verify(&Host, publics, proof)
}

#[test]
fn accepts_an_honest_proof_and_no_changed_one() {
    assert!(ok(PUBLICS, PROOF));
    let mut tried = 0;
    for i in (0..PROOF.len()).step_by(13) {
        let mut p = PROOF.to_vec();
        p[i] ^= 1 << (i % 8);
        assert!(!ok(PUBLICS, &p), "proof byte {i}");
        tried += 1;
    }
    for i in 0..8 * PUBLICS.len() {
        let mut p = PUBLICS.to_vec();
        p[i / 8] ^= 1 << (i % 8);
        assert!(!ok(&p, PROOF), "public bit {i}");
        tried += 1;
    }
    println!("{tried} changed proofs refused");
}

#[test]
fn refuses_other_lengths_and_encodings() {
    for n in [0, 1, 31, 32, PROOF.len() / 2, PROOF.len() - 1] {
        assert!(!ok(PUBLICS, &PROOF[..n]));
    }
    assert!(!ok(PUBLICS, &[PROOF, &[0]].concat()));
    assert!(!ok(&PUBLICS[..112], PROOF) && !ok(&[PUBLICS, &[0; 4]].concat(), PROOF));
    // The same values with p added.
    for i in 0..29 {
        let mut p = PUBLICS.to_vec();
        let Some(w) = word(PUBLICS, i).checked_add(P as u32) else { continue };
        p[4 * i..4 * i + 4].copy_from_slice(&w.to_le_bytes());
        assert!(!ok(&p, PROOF), "word {i}");
    }
}

/// Made by a prover that skips its own checks, for a leaf of the other side.
#[test]
fn refuses_a_proof_of_a_false_statement() {
    let publics = include_bytes!("../testdata/publics-cheat.bin");
    assert!(!ok(publics, include_bytes!("../testdata/proof-cheat.bin")));
}
