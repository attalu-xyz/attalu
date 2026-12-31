//! Proves that somebody owns one note of the vault without saying which.
//!
//! leaf = H(sk, side), nullifier = H(sk, campaign), root = Merkle(leaf). `ctx` is
//! public and unconstrained: the proof is worthless with any other. Field elements
//! are KoalaBear, 4 bytes little endian, as the contract reads them.
//! Research code, not audited.
use p3_field::{PrimeCharacteristicRing, PrimeField64};
use pq_circuit::{Circuit, CircuitBuilder};
use pq_primitives::{Digest, Dst, KbP2, Suite};
use pq_prover::StatementId;
use pq_prover_b::field::Kb6;
use pq_prover_c::{CConfig, CParams, config::PowSites};

type F = <KbP2 as Suite>::F;
/// Nine field elements.
pub type Words = [u8; 36];

pub const DEPTH: usize = 32;
const CAMPAIGN: u32 = 1;
const SIDE: u32 = 0;
const D: usize = KbP2::DIGEST_LEN;

/// The contract's `params.rs` belongs to exactly this circuit: any change here,
/// even of the order of calls, needs new parameters there.
fn circuit() -> Circuit<KbP2> {
    let mut b = CircuitBuilder::<KbP2>::new();
    let (root, nullifier) = (b.public(D), b.public(D));
    let (campaign, side) = (b.public(1), b.public(1));
    b.public_unconstrained(D);
    let wires = |b: &mut CircuitBuilder<KbP2>, n: usize| (0..n).map(|_| b.witness()).collect::<Vec<_>>();
    let sk = wires(&mut b, KbP2::SECRET_LEN);
    let siblings: Vec<_> = (0..DEPTH).map(|_| wires(&mut b, D)).collect();
    let bits = wires(&mut b, DEPTH);
    let n = b.hash(Dst::NoteNfV1, &[&sk[..], &campaign[..]].concat());
    for (&p, &q) in nullifier.iter().zip(&n.digest) {
        b.assert_eq(p, q);
    }
    let leaf = b.hash(Dst::Kdf, &[&sk[..], &side[..]].concat());
    let top = b.merkle_root(&leaf, &siblings, &bits);
    for (&p, &q) in root.iter().zip(&top.digest) {
        b.assert_eq(p, q);
    }
    b.build()
}
fn config() -> CConfig<KbP2, Kb6> {
    let params = CParams {
        aux: 16,
        foldings: vec![5, 2],
        log_domains: vec![14, 12],
        queries: vec![48, 53],
        pow: PowSites { zero: 0, ood: 0, batch: 6, query: 16, fold: 10 },
        cap_height: 0,
        salt_elems: 5,
    };
    CConfig::new(StatementId::ZK_TRANSFER, &circuit(), params).expect("fixed parameters")
}
/// The one byte input the statement id asks for; this circuit has none.
const NO_BYTES: [u8; 32] = [0; 32];

/// Any 24 random bytes are a secret.
fn secret(sk: &[u8; 24]) -> Vec<F> {
    sk.chunks_exact(4).map(|b| F::from_u32(u32::from_le_bytes(b.try_into().unwrap()))).collect()
}
fn elems(b: &[u8]) -> Result<Vec<F>, String> {
    let words = b.chunks_exact(4).map(|b| u32::from_le_bytes(b.try_into().unwrap()));
    words
        .map(|w| if (w as u64) < F::ORDER_U64 { Ok(F::from_u32(w)) } else { Err("not a field element".into()) })
        .collect()
}
fn bytes<const N: usize>(x: &[F]) -> [u8; N] {
    let b: Vec<u8> = x.iter().flat_map(|x| (x.as_canonical_u64() as u32).to_le_bytes()).collect();
    b.try_into().unwrap()
}
fn hash(dst: Dst, sk: &[F], n: u32) -> Digest<F> {
    KbP2::hash(dst, &[sk, &[F::from_u32(n)]].concat())
}

/// What to deposit for the secret `sk`. One secret pays for one note.
pub fn leaf(sk: &[u8; 24]) -> Words {
    bytes(&hash(Dst::Kdf, &secret(sk), SIDE).0)
}
/// The number that marks the note of `sk` as spent.
pub fn nullifier(sk: &[u8; 24]) -> Words {
    bytes(&hash(Dst::NoteNfV1, &secret(sk), CAMPAIGN).0)
}
/// A node of the vault's tree. An empty leaf is all zeros.
pub fn parent(left: &Words, right: &Words) -> Result<Words, String> {
    Ok(bytes(&KbP2::compress(&Digest(elems(left)?), &Digest(elems(right)?)).0))
}
/// Proves the note of `sk`, the leaf number `index`, for the words `ctx` that the
/// contract gives for the receiver. `siblings` go from the leaves to the top.
pub fn prove(sk: &[u8; 24], index: u32, siblings: &[Words], ctx: &Words) -> Result<([u8; 116], Vec<u8>), String> {
    if siblings.len() != DEPTH {
        return Err(format!("{} siblings, not {DEPTH}", siblings.len()));
    }
    let sk = secret(sk);
    let mut witness = sk.clone();
    let mut node = hash(Dst::Kdf, &sk, SIDE);
    for (level, sibling) in siblings.iter().enumerate() {
        let s = Digest(elems(sibling)?);
        witness.extend(&s.0);
        node = if index >> level & 1 == 0 { KbP2::compress(&node, &s) } else { KbP2::compress(&s, &node) };
    }
    witness.extend((0..DEPTH).map(|l| F::from_u32(index >> l & 1)));
    let mut publics = node.0;
    publics.extend(hash(Dst::NoteNfV1, &sk, CAMPAIGN).0);
    publics.extend([CAMPAIGN, SIDE].map(F::from_u32));
    publics.extend(elems(ctx)?);
    let proof = config().prove_with_entropy(&publics, &witness, &[&NO_BYTES], pq_prover::os_entropy);
    Ok((bytes(&publics), proof.map_err(|e| format!("{e:?}"))?.bytes))
}

#[cfg(test)]
mod test {
    use super::*;

    #[allow(dead_code)]
    mod params {
        include!("../../contracts/verifier/src/params.rs");
    }

    /// The contract's numbers are those of this circuit and configuration.
    #[test]
    fn the_contract_verifies_this_circuit() {
        let c = config();
        let binding = c.binding(&[&NO_BYTES]).unwrap();
        let bytes: Vec<u8> = binding.iter().flat_map(|x| (x.as_canonical_u64() as u32).to_le_bytes()).collect();
        assert_eq!(pq_primitives::proof_hash::sha(0, &[&[0; 32], &bytes]), params::STATE0);
        let r = circuit().r1cs();
        assert_eq!((r.num_constraints(), r.log_witness()), (params::ROWS, params::LOGW));
        let d = c.dims();
        assert_eq!(d.stages.len(), params::STAGES.len());
        for (a, b) in d.stages.iter().zip(&params::STAGES) {
            assert_eq!(
                (a.log_fold, a.row.main, a.row.aux, a.row.seed, a.pad, a.log_domain, a.cap_height),
                (b.fold, b.main, b.aux, b.seed, b.pad, b.log_domain, b.cap_height)
            );
        }
        for (dst, tag) in [(Dst::Kdf, params::TAG_LEAF), (Dst::NoteNfV1, params::TAG_NF)] {
            let ours: Vec<F> = tag.iter().map(|&x| F::from_i32(x)).collect();
            assert_eq!(pq_primitives::dst_tag::<KbP2>(dst), ours);
        }
    }

    /// Our own full verifier accepts a proof for its publics and for no others.
    #[test]
    fn proves() {
        let sk = [7; 24];
        let siblings: Vec<Words> = (0..DEPTH).map(|i| leaf(&[i as u8; 24])).collect();
        let ctx = nullifier(&[9; 24]);
        let (publics, proof) = prove(&sk, 0b1011, &siblings, &ctx).unwrap();
        let ok = |p: &[u8]| config().verify(&elems(p).unwrap(), &[&NO_BYTES], &proof).is_ok();
        assert!(ok(&publics));
        for word in 0..29 {
            let mut p = publics;
            p[4 * word] ^= 1;
            assert!(!ok(&p), "word {word}");
        }
        assert_eq!((&publics[36..72], &publics[80..]), (&nullifier(&sk)[..], &ctx[..]));
        assert!(prove(&sk, 0, &siblings[1..], &ctx).is_err());
        assert!(prove(&sk, 0, &siblings, &[255; 36]).is_err());
        assert!(parent(&[255; 36], &ctx).is_err());
    }
}
