//! All randomness of a proof, drawn once and before anything else.
use crate::field::{F, P, bytes};
use crate::transcript::{candidate, sha};
use verifier::params::*;

/// SHA-256 in counter mode under a key that is the hash of 32 fresh bytes of the
/// system AND of the witness and the publics. If the system's bytes are bad, the
/// masks are still unknown to whoever does not know the secret, and two different
/// statements never share them.
pub struct Rng {
    key: [u8; 32],
    ctr: u64,
    block: [u8; 32],
    at: usize,
}
impl Rng {
    pub fn new(system: &[u8; 32], witness: &[F], publics: &[u8]) -> Rng {
        let mut b = b"ticket prover masks v1".to_vec();
        b.extend_from_slice(system);
        b.extend_from_slice(publics);
        witness.iter().for_each(|x| b.extend_from_slice(&bytes(*x)));
        Rng {
            key: sha(&b),
            ctr: 0,
            block: [0; 32],
            at: 8,
        }
    }
    /// Uniform: 31 bits, refused above p.
    pub fn element(&mut self) -> F {
        loop {
            if self.at == 8 {
                let mut b = [0; 40];
                b[..32].copy_from_slice(&self.key);
                b[32..].copy_from_slice(&self.ctr.to_le_bytes());
                self.block = sha(&b);
                self.ctr += 1;
                self.at = 0;
            }
            self.at += 1;
            if let Some(x) = candidate(&self.block, self.at - 1) {
                return x;
            }
        }
    }
    fn elements(&mut self, n: usize) -> Vec<F> {
        (0..n).map(|_| self.element()).collect()
    }
}
const _: () = assert!(P > 1 << 30, "refusals are rare");

/// Mask words per row of a stage's sumcheck: two extension elements.
pub const ROUND: usize = 2 * K;
/// Coefficients of the outer sumcheck's mask polynomial, five for each of 16 tails.
pub const OUTER: usize = 5 * (LOGW + 2);

/// What each family hides is argued in `protocol`. In base-field words.
#[derive(Clone)]
pub struct Masks {
    /// One extension element for each of the three evaluations after the outer sumcheck.
    pub evaluations: Vec<F>,
    /// The outer mask polynomial, then the auxiliary words that no weight reads.
    pub outer: Vec<F>,
    /// For each stage and row, the mask of the stage's sumcheck.
    pub rounds: [Vec<F>; 2],
    /// For each stage and row, one coefficient per query.
    pub seeds: [Vec<F>; 2],
    /// For each stage and leaf.
    pub salts: [Vec<F>; 2],
    /// For the out-of-domain answer.
    pub pad: Vec<F>,
    /// The row that hides the opened message of the base case.
    pub base: Vec<F>,
}
impl Masks {
    pub fn draw(rng: &mut Rng) -> Masks {
        let [s, l] = &STAGES;
        Masks {
            evaluations: rng.elements(3 * K),
            outer: rng.elements((s.aux << s.fold) - 3 * K),
            rounds: [rng.elements(ROUND << s.fold), rng.elements(ROUND << l.fold)],
            seeds: [
                rng.elements(s.seed << s.fold),
                rng.elements((K * l.seed) << l.fold),
            ],
            salts: [s, l].map(|s| rng.elements(SALT << s.log_domain)),
            pad: rng.elements(K * s.pad),
            base: rng.elements(K * (l.seed + l.main + l.aux) + ROUND),
        }
    }
}
