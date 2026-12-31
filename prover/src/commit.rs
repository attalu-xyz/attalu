//! Reed–Solomon encoding on the coset 3·⟨ω⟩ and the salted Merkle tree over it.
use crate::field::{F, powers};
use crate::transcript::{Transcript, sha};
use verifier::params::{SALT, Stage};

pub struct Oracle<'a> {
    /// The leaves' values, `width` for each point of the domain.
    values: Vec<F>,
    width: usize,
    salts: &'a [F],
    /// Every level, leaves first.
    tree: Vec<Vec<[u8; 32]>>,
}

/// Evaluates `width` interleaved polynomials, coefficient e of polynomial i at
/// e·width + i, in all points 3·ω^x; the values of point x at x·width.
fn encode(s: &Stage, coefficients: &[F], width: usize) -> Vec<F> {
    let n = 1 << s.log_domain;
    let mut v = vec![F::ZERO; n * width];
    for ((e, row), shift) in coefficients
        .chunks(width)
        .enumerate()
        .zip(powers(F::new(3)))
    {
        let at = e.reverse_bits() >> (usize::BITS as usize - s.log_domain);
        for (x, &c) in v[at * width..].iter_mut().zip(row) {
            *x = c * shift;
        }
    }
    let twiddles: Vec<F> = powers(F::from_centred(s.omega[0])).take(n / 2).collect();
    let mut half = 1;
    while half < n {
        for block in v.chunks_mut(2 * half * width) {
            let (lo, hi) = block.split_at_mut(half * width);
            let pairs = lo.chunks_mut(width).zip(hi.chunks_mut(width));
            for ((lo, hi), &w) in pairs.zip(twiddles.iter().step_by(n / 2 / half)) {
                for (a, b) in lo.iter_mut().zip(hi) {
                    let t = *b * w;
                    (*a, *b) = (*a + t, *a - t);
                }
            }
        }
        half *= 2;
    }
    v
}

impl<'a> Oracle<'a> {
    /// Commits to the polynomials and sends the root. Each leaf has its own salt.
    pub fn commit(
        t: &mut Transcript,
        s: &Stage,
        coefficients: &[F],
        width: usize,
        salts: &'a [F],
    ) -> Self {
        let values = encode(s, coefficients, width);
        let mut buf = Vec::with_capacity(1 + 4 * (width + SALT));
        let leaves = values
            .chunks(width)
            .zip(salts.chunks(SALT))
            .map(|(row, salt)| {
                buf.clear();
                buf.push(2);
                row.iter()
                    .chain(salt)
                    .for_each(|x| buf.extend_from_slice(&x.bytes()));
                sha(&buf)
            });
        let mut tree: Vec<Vec<[u8; 32]>> = vec![leaves.collect()];
        for l in 0..s.log_domain - s.cap_height {
            let node = |c: &[[u8; 32]; 2]| {
                let mut b = [3; 65];
                b[1..].copy_from_slice(c.as_flattened());
                sha(&b)
            };
            tree.push(tree[l].as_chunks().0.iter().map(node).collect());
        }
        t.send_bytes(tree[tree.len() - 1].as_flattened());
        Oracle {
            values,
            width,
            salts,
            tree,
        }
    }

    /// Writes the leaves (ascending, distinct), the first `shown` values of each, and
    /// the siblings the verifier cannot compute.
    pub fn open(&self, proof: &mut Vec<u8>, mut leaves: Vec<usize>, shown: usize) {
        count(proof, leaves.len());
        for &x in &leaves {
            let row = &self.values[x * self.width..][..shown];
            let salt = &self.salts[x * SALT..][..SALT];
            row.iter()
                .chain(salt)
                .for_each(|v| proof.extend_from_slice(&v.bytes()));
        }
        let mut siblings = Vec::new();
        for level in &self.tree[..self.tree.len() - 1] {
            for &x in &leaves {
                if leaves.binary_search(&(x ^ 1)).is_err() {
                    siblings.push(level[x ^ 1]);
                }
            }
            leaves.iter_mut().for_each(|x| *x /= 2);
            leaves.dedup();
        }
        count(proof, siblings.len());
        proof.extend_from_slice(siblings.as_flattened());
    }
}
/// Two-byte LEB128 is enough: at most 53 leaves of 14 siblings each.
fn count(proof: &mut Vec<u8>, n: usize) {
    if n < 128 {
        proof.push(n as u8);
    } else {
        proof.extend_from_slice(&[(n % 128) as u8 | 128, (n / 128) as u8]);
    }
}
