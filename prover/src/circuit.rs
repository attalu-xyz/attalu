//! The one circuit, read off `verifier::transposed`: which rows A·z ∘ B·z = C·z
//! it combines and in which order the variables z lie.
//!
//! z = sk (6) ‖ siblings (32·9) ‖ bits (32) ‖ cells (14908). The hash calls are the
//! nullifier, the leaf, then the parents upwards. A call has two cells and two rows
//! for each cube: s·s = c₀, c₀·s = c₁. A level first has the rows bit·bit = bit and
//! bit·(sibling − node) = left − node, with the nine words of `left` as cells.
use crate::field::{F, centred, from_centred};
use p3_field::PrimeCharacteristicRing;
use verifier::params::*;

pub const SIBLINGS: usize = 6;
pub const BITS: usize = SIBLINGS + 9 * DEPTH;
const FIRST_CELL: usize = BITS + DEPTH;
/// Cubes of one permutation, two cells each.
const PERMUTATION: usize = 2 * (8 * 24 + 23);

type Digest = [F; 9];

fn external(s: &mut [F; 24]) {
    let mut sums = [F::ZERO; 4];
    for b in s.as_chunks_mut::<4>().0 {
        let x = *b;
        let sum: F = x.into_iter().sum();
        for i in 0..4 {
            let next = x[(i + 1) % 4];
            b[i] = sum + x[i] + next + next;
            sums[i] += b[i];
        }
    }
    for i in 0..24 {
        s[i] += sums[i % 4];
    }
}

pub struct Walk<'a> {
    /// The cells not reached yet.
    cells: &'a mut [F],
    /// Compute the cells, or else take them as they are.
    fill: bool,
    /// Az, Bz, Cz.
    pub rows: [Vec<F>; 3],
}
impl Walk<'_> {
    fn row(&mut self, a: F, b: F, c: F) {
        for (rows, x) in self.rows.iter_mut().zip([a, b, c]) {
            rows.push(x);
        }
    }
    fn cell(&mut self, value: F) -> F {
        let (cell, rest) = std::mem::take(&mut self.cells)
            .split_first_mut()
            .expect("a cell");
        if self.fill {
            *cell = value;
        }
        self.cells = rest;
        *cell
    }
    /// x := (x + c)³.
    fn cube(&mut self, x: &mut F, c: i32) {
        let s = *x + from_centred(c);
        let square = self.cell(s * s);
        self.row(s, s, square);
        *x = self.cell(square * s);
        self.row(square, s, *x);
    }
    fn full(&mut self, s: &mut [F; 24], rounds: &[[i32; 24]]) {
        for rc in rounds {
            for (x, &c) in s.iter_mut().zip(rc) {
                self.cube(x, c);
            }
            external(s);
        }
    }
    fn permute(&mut self, s: &mut [F; 24]) {
        external(s);
        self.full(s, &RC_FULL[..4]);
        for &c in &RC_PARTIAL {
            self.cube(&mut s[0], c);
            let sum: F = s.iter().copied().sum();
            for (x, &d) in s.iter_mut().zip(&DIAG) {
                *x = sum + *x * from_centred(d);
            }
        }
        self.full(s, &RC_FULL[4..]);
    }
    fn sponge(&mut self, sk: &[F; 6], last: F, tag: &[i32; 8]) -> Digest {
        let mut s = [F::ZERO; 24];
        s[0] = F::new(7);
        for (x, &t) in s[1..9].iter_mut().zip(tag) {
            *x = from_centred(t);
        }
        s[9..15].copy_from_slice(sk);
        s[15] = last;
        self.permute(&mut s);
        std::array::from_fn(|i| s[9 + i])
    }
    fn parent(&mut self, left: &Digest, right: &Digest) -> Digest {
        let mut s = [F::ZERO; 24];
        s[..9].copy_from_slice(left);
        s[9..18].copy_from_slice(right);
        self.permute(&mut s);
        std::array::from_fn(|i| left[i] + right[i] + s[i] + s[9 + i])
    }
}

/// H(tag, sk, last), outside any proof.
pub fn hash(sk: &[F; 6], last: u32, tag: &[i32; 8]) -> Digest {
    let mut cells = [F::ZERO; PERMUTATION];
    Walk {
        cells: &mut cells,
        fill: true,
        rows: Default::default(),
    }
    .sponge(sk, F::new(last), tag)
}

/// Az, Bz, Cz of any z. With `fill`, first makes z and the publics satisfy them:
/// the cells of z are computed, and the root and the nullifier of `publics`.
pub fn rows(z: &mut [F], publics: &mut [F; PUBLICS], fill: bool) -> [Vec<F>; 3] {
    let (head, cells) = z.split_at_mut(FIRST_CELL);
    let sk: &[F; 6] = head[..6].try_into().expect("six words");
    // The first 18 rows compare the digests with the publics, set below.
    let mut rows = [(); 3].map(|()| Vec::with_capacity(1 << LOGW));
    rows.iter_mut().for_each(|r| r.resize(18, F::ZERO));
    let mut w = Walk {
        cells: &mut cells[..CELLS],
        fill,
        rows,
    };

    let nullifier = w.sponge(sk, publics[18], &TAG_NF);
    let mut node = w.sponge(sk, publics[19], &TAG_LEAF);
    for l in 0..DEPTH {
        let bit = head[BITS + l];
        let sibling = &head[SIBLINGS + 9 * l..][..9];
        w.row(bit, bit, bit);
        let left: Digest = std::array::from_fn(|i| {
            let (cur, sib) = (node[i], sibling[i]);
            let left = w.cell(cur + bit * (sib - cur));
            w.row(bit, sib - cur, left - cur);
            left
        });
        let right = std::array::from_fn(|i| sibling[i] + node[i] - left[i]);
        node = w.parent(&left, &right);
    }
    if fill {
        publics[..9].copy_from_slice(&node);
        publics[9..18].copy_from_slice(&nullifier);
    }
    for i in 0..9 {
        w.rows[2][i] = nullifier[i] - publics[9 + i];
        w.rows[2][9 + i] = node[i] - publics[i];
    }
    w.rows
}

pub fn centred_publics(publics: &[F; PUBLICS]) -> [i32; PUBLICS] {
    publics.map(centred)
}
