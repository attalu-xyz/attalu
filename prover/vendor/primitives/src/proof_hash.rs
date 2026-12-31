//! Proof-system hashing of spec §1.5, native reference: the Merkle-leaf
//! sponge, the Merkle-node compression and the Fiat–Shamir transcript
//! (duplex) of the proof system, kept apart from the statement hashing of
//! §1.2–§1.4.
//!
//! State layout as in §1.2: `state[0..D]` is the capacity, `state[D..W]` the
//! rate. Every proof-sponge permutation has lane `W − 1` set to the reserved
//! constant `1`, so a block carries `R − 1` data elements in lanes
//! `D..W − 1`; a node permutes `l ‖ r ‖ 1 ‖ 0^{W−2D−1}`. `P` is the suite's
//! proof permutation ([`Suite::proof_permute`]).
//!
//! The RNG hedge stream ([`proof_rng_stream`]) is the reference of the
//! prover's random generators, the counter-mode stream
//! ([`proof_rng_ctr_stream`]) the reference of its counter-mode bulk
//! randomness.
//!
//! The prover's Plonky3 types (crate `pq-prover`) must give the same outputs.

use std::collections::VecDeque;

use p3_field::{BasedVectorSpace, PrimeCharacteristicRing, PrimeField64};

use crate::suite::{Digest, Dst, Suite};

/// Prover B's protocol string of the FRI candidate (spec §12.2, protocol
/// element `1`), absorbed between items 2 and 3 of the binding as
/// `[|b|] ‖ bytes_to_elems(b)`, `|b|` its byte length.
pub const PROVER_B_FRI: &str = "logos-pq/prover-b/fri/v1";
/// Prover B's protocol string of the STIR candidate (spec §12.2, §12.8,
/// protocol element `2`).
pub const PROVER_B_STIR: &str = "logos-pq/prover-b/stir/v1";
/// Prover B's protocol string of the WHIR candidate (spec §12.2, protocol
/// element `3`, reserved).
pub const PROVER_B_WHIR: &str = "logos-pq/prover-b/whir/v1";
/// Prover B's protocol strings, entry `i` that of protocol element `i + 1`
/// (spec §12.2). None has a byte length of 13, the element count that
/// starts prover A's item 3.
pub const PROVER_B_PROTOCOLS: [&str; 3] = [PROVER_B_FRI, PROVER_B_STIR, PROVER_B_WHIR];

/// Prover A2's protocol string (spec §13.2), absorbed between items 2 and 3
/// of the binding as `[|b|] ‖ bytes_to_elems(b)`, `|b| = 21`: the element
/// after item 2 is `13` in prover A, `24` or `25` in prover B and `21` in A2.
pub const PROVER_A2_PROTOCOL: &str = "logos-pq/prover-a2/v1";

/// Prover C's protocol string (spec §14.2), absorbed between items 2 and 3 of
/// the binding as `[|b|] ‖ bytes_to_elems(b)`, `|b| = 20`: the element after
/// item 2 is `13` in prover A, `24` or `25` in prover B, `21` in prover A2
/// and `20` in C.
pub const PROVER_C_PROTOCOL: &str = "logos-pq/prover-c/v1";

/// Elements of data per proof-sponge block: `R − 1 = W − D − 1` (7 on
/// Goldilocks, 14 on KoalaBear).
pub const fn proof_rate<S: Suite>() -> usize {
    S::WIDTH - S::DIGEST_LEN - 1
}

/// SHA-256 with a one-byte domain tag (agent-opt experiment): 0 absorb,
/// 1 squeeze, 2 leaf, 3 node.
pub fn sha(tag: u8, parts: &[&[u8]]) -> [u8; 32] {
    #[cfg(target_arch = "wasm32")]
    {
        #[link(wasm_import_module = "h")]
        unsafe extern "C" { fn sha256(p: *const u8, n: usize, out: *mut u8); }
        let mut b = vec![tag];
        parts.iter().for_each(|p| b.extend_from_slice(p));
        let mut o = [0u8; 32];
        unsafe { sha256(b.as_ptr(), b.len(), o.as_mut_ptr()) };
        return o;
    }
    #[cfg(not(target_arch = "wasm32"))]
    {
    use sha2::Digest as _;
    let mut h = sha2::Sha256::new();
    h.update([tag]);
    parts.iter().for_each(|p| h.update(p));
    h.finalize().into()
    }
}
fn le<F: PrimeField64>(x: &[F]) -> Vec<u8> {
    x.iter().flat_map(|x| u32::try_from(x.as_canonical_u64()).expect("31-bit field").to_le_bytes()).collect()
}
/// 256 bits as nine 30-bit elements, without loss.
pub fn digest_of_bytes<F: PrimeField64>(b: &[u8; 32]) -> Digest<F> {
    let (mut acc, mut n, mut at) = (0u64, 0, 0);
    Digest((0..9).map(|_| {
        while n < 30 && at < 32 {
            acc |= u64::from(u32::from_le_bytes([b[at], b[at + 1], b[at + 2], b[at + 3]])) << n;
            (n, at) = (n + 32, at + 4);
        }
        let x = acc & 0x3fff_ffff;
        (acc, n) = (acc >> 30, n.max(30) - 30);
        F::from_u64(x)
    }).collect())
}
/// The inverse of [`digest_of_bytes`]; panics on a digest it cannot give.
pub fn digest_bytes<F: PrimeField64>(d: &Digest<F>) -> [u8; 32] {
    let mut out = [0u8; 32];
    assert_eq!(d.0.len(), 9);
    let (mut acc, mut n, mut at) = (0u64, 0, 0);
    for x in &d.0 {
        let x = x.as_canonical_u64();
        assert!(x < 1 << 30, "not a SHA-256 digest");
        acc |= x << n;
        n += 30;
        if n >= 32 && at < 32 {
            out[at..at + 4].copy_from_slice(&(acc as u32).to_le_bytes());
            (acc, n, at) = (acc >> 32, n - 32, at + 4);
        }
    }
    assert!(acc == 0 && at == 32, "not a SHA-256 digest");
    out
}

/// The Merkle-leaf hash of §1.5: capacity `[len, tag(PROOF_LEAF_V1)]`, input
/// written over lanes `D..W − 1` in zero-filled blocks of `R − 1`, lane
/// `W − 1` set to `1` before each permutation (one permutation for the
/// empty input); the digest is `state[D..2D]`.
pub fn proof_leaf_hash<S: Suite>(input: &[S::F]) -> Digest<S::F> {
    digest_of_bytes(&sha(2, &[&le(input)]))
}

/// The state of a proof sponge of `dst` (a proof tag) after absorbing
/// `input` (§1.5, *Leaf and RNG-hedge sponges*).
fn proof_sponge<S: Suite>(dst: Dst, input: &[S::F]) -> Vec<S::F> {
    let (w, d) = (S::WIDTH, S::DIGEST_LEN);
    let len = input.len() as u64;
    assert!(len < S::F::ORDER_U64, "proof sponge: input length below p");
    let mut state = vec![S::F::ZERO; w];
    state[0] = S::F::from_u64(len);
    state[1..d].copy_from_slice(&crate::dst_tag::<S>(dst));
    if input.is_empty() {
        state[w - 1] = S::F::ONE;
        S::proof_permute(&mut state);
    }
    for block in input.chunks(proof_rate::<S>()) {
        state[d..w - 1].fill(S::F::ZERO);
        state[d..d + block.len()].copy_from_slice(block);
        state[w - 1] = S::F::ONE;
        S::proof_permute(&mut state);
    }
    state
}

/// The first `n` elements of the RNG hedge stream of §1.5 over `input`
/// (*RNG hedge*): the hedge sponge (capacity `[len, tag(PROOF_RNG_V1)]`,
/// blocks as a leaf's), then lanes `D..W − 1` in order, and, once they are
/// used up, lane `W − 1` set to `1` and `P` applied to the rest of the state
/// as it is (a squeeze), lanes `D..W − 1` again.
pub fn proof_rng_stream<S: Suite>(input: &[S::F], n: usize) -> Vec<S::F> {
    let (w, d) = (S::WIDTH, S::DIGEST_LEN);
    let mut state = proof_sponge::<S>(Dst::ProofRngV1, input);
    let mut out = Vec::with_capacity(n);
    while out.len() < n {
        if !out.is_empty() {
            state[w - 1] = S::F::ONE;
            S::proof_permute(&mut state);
        }
        out.extend(state[d..w - 1].iter().take(n - out.len()));
    }
    out
}

/// Elements of a block of the counter-mode bulk stream: `W − 1 − D` (7 on
/// Goldilocks, 14 on KoalaBear), the output lanes `D..W − 1`.
pub const fn proof_rng_ctr_block<S: Suite>() -> usize {
    S::WIDTH - 1 - S::DIGEST_LEN
}

/// Blocks `first, first + 1, …, first + n − 1` of the counter-mode bulk
/// stream of §1.5 (`PROOF_RNG_CTR_V1`) keyed by `key` (`D` elements),
/// concatenated: block `i` is `P2(x)[D..W − 1]` with
/// `x = [i] ‖ tag(PROOF_RNG_CTR_V1) ‖ key ‖ 0^{W − 2D − 1} ‖ [1]`, `P2` the
/// Poseidon2 permutation of the suite's field and width
/// ([`Suite::poseidon2_permute`], in every suite). Panics unless `key` has
/// `D` elements and every block index is below `p`.
pub fn proof_rng_ctr_stream<S: Suite>(key: &[S::F], first: u64, n: usize) -> Vec<S::F> {
    let (w, d) = (S::WIDTH, S::DIGEST_LEN);
    assert_eq!(key.len(), d, "counter-mode key: D elements");
    assert!(
        first.saturating_add(n as u64) <= S::F::ORDER_U64,
        "counter-mode block index below p"
    );
    let tag = crate::dst_tag::<S>(Dst::ProofRngCtrV1);
    let mut out = Vec::with_capacity(n * proof_rng_ctr_block::<S>());
    for i in first..first + n as u64 {
        let mut x = vec![S::F::ZERO; w];
        x[0] = S::F::from_u64(i);
        x[1..d].copy_from_slice(&tag);
        x[d..2 * d].copy_from_slice(key);
        x[w - 1] = S::F::ONE;
        S::poseidon2_permute(&mut x);
        out.extend_from_slice(&x[d..w - 1]);
    }
    out
}

/// The Merkle-node compression of §1.5: Jive_2 (§1.4) on
/// `x = l ‖ r ‖ 1 ‖ 0^{W−2D−1}`, output `i < D` is
/// `(x + P(x))[i] + (x + P(x))[D + i]`. Panics unless both digests have `D`
/// elements.
pub fn proof_compress<S: Suite>(l: &Digest<S::F>, r: &Digest<S::F>) -> Digest<S::F> {
    digest_of_bytes(&sha(3, &[&digest_bytes(l), &digest_bytes(r)]))
}

/// The Fiat–Shamir transcript of §1.5 (*Transcript (duplex)*): capacity
/// `[0, tag(PROOF_TRANSCRIPT_V1)]`, observations queued and written over the
/// rate (lanes `D..D + m`, the rest of `D..W − 1` zeroed), lane `W − 1` set
/// to `1` before each permutation, samples read from lanes `D..W − 1` in
/// order.
#[derive(Clone, Debug)]
pub struct ProofTranscript<S: Suite> {
    /// The chaining value: SHA-256(0 ‖ state ‖ observed bytes) at each absorb.
    pub state: [u8; 32],
    input: Vec<u8>,
    _s: core::marker::PhantomData<S>,
    output: VecDeque<S::F>,
    ctr: u32,
}

impl<S: Suite> ProofTranscript<S> {
    pub fn new(binding: &[S::F]) -> Self {
        let mut t = Self { state: [0; 32], input: Vec::new(), _s: core::marker::PhantomData, output: VecDeque::new(), ctr: 0 };
        binding.iter().for_each(|&x| t.observe(x));
        t
    }
    /// Hashes what is queued into the state.
    pub fn seal(&mut self) {
        self.state = sha(0, &[&self.state, &self.input]);
        self.input.clear();
        self.output.clear();
        self.ctr = 0;
    }
    pub fn observe(&mut self, x: S::F) {
        self.input.extend_from_slice(&(x.as_canonical_u64() as u32).to_le_bytes());
    }
    /// A digest, as its 32 bytes.
    pub fn observe_digest(&mut self, d: &Digest<S::F>) {
        self.input.extend(digest_bytes(d));
    }
    pub fn observe_ext<EF: BasedVectorSpace<S::F>>(&mut self, x: &EF) {
        x.as_basis_coefficients_slice().iter().for_each(|&c| self.observe(c));
    }
    pub fn sample(&mut self) -> S::F {
        if !self.input.is_empty() {
            self.seal();
        }
        while self.output.is_empty() {
            let block = sha(1, &[&self.state, &self.ctr.to_le_bytes()]);
            self.ctr += 1;
            // 31 bits, refused above p: exactly uniform.
            self.output.extend(block.chunks(4).filter_map(|c| {
                let x = u64::from(u32::from_le_bytes(c.try_into().unwrap()) & 0x7fff_ffff);
                (x < S::F::ORDER_U64).then(|| S::F::from_u64(x))
            }));
        }
        self.output.pop_front().unwrap()
    }
    pub fn sample_ext<EF: BasedVectorSpace<S::F>>(&mut self) -> EF {
        EF::from_basis_coefficients_fn(|_| self.sample())
    }
    pub fn sample_bits(&mut self, bits: usize) -> usize {
        assert!(bits <= 24);
        (self.sample().as_canonical_u64() & ((1u64 << bits) - 1)) as usize
    }
    pub fn check_witness(&mut self, bits: usize, witness: S::F) -> bool {
        if bits == 0 {
            return witness == S::F::ZERO;
        }
        self.observe(witness);
        self.sample_bits(bits) == 0
    }
    pub fn grind(&mut self, bits: usize) -> S::F {
        let witness = (0..S::F::ORDER_U64).map(S::F::from_u64).find(|&w| self.clone().check_witness(bits, w)).expect("a witness");
        assert!(self.check_witness(bits, witness));
        witness
    }
}
