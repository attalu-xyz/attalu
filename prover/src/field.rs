//! KoalaBear from Plonky3, and its extension `F[X]/(X⁶ + X³ + 1)`, which Plonky3 lacks.
//! Plonky3's `F::new` and `Sum` reduce with `%`, here also on secret words: how long that takes may depend on them.
use p3_field::{PrimeCharacteristicRing, PrimeField32};
use std::iter::Sum;
use std::ops::{Add, AddAssign, Mul, Sub};
use verifier::params::K;

pub use p3_koala_bear::KoalaBear as F;
pub const P: u32 = F::ORDER_U32;

pub fn from_centred(x: i32) -> F {
    F::new(x.wrapping_add((P as i32) & (x >> 31)) as u32)
}
pub fn bytes(x: F) -> [u8; 4] {
    x.as_canonical_u32().to_le_bytes()
}

#[derive(Clone, Copy, Default, PartialEq, Eq, Debug)]
pub struct E(pub [F; K]);
impl E {
    pub const ZERO: E = E([F::ZERO; K]);
    pub fn one() -> E {
        E::basis(0)
    }
    /// Xⁱ.
    pub fn basis(i: usize) -> E {
        let mut e = E::ZERO;
        e.0[i] = F::ONE;
        e
    }
    /// The verifier's representation.
    pub fn from_centred(x: [i32; K]) -> E {
        E(x.map(from_centred))
    }
    pub fn centred(self) -> [i32; K] {
        self.0.map(centred)
    }
}
/// The residue of least absolute value, as the verifier keeps it.
pub fn centred(x: F) -> i32 {
    let x = x.as_canonical_u32();
    x.wrapping_sub(P & (((P / 2).wrapping_sub(x) as i32) >> 31) as u32) as i32
}
/// Elements from their coordinates.
pub fn exts(v: &[F]) -> Vec<E> {
    v.as_chunks::<K>().0.iter().map(|c| E(*c)).collect()
}
impl From<F> for E {
    fn from(x: F) -> E {
        let mut e = E::ZERO;
        e.0[0] = x;
        e
    }
}
impl From<u32> for E {
    fn from(x: u32) -> E {
        F::new(x).into()
    }
}
impl Add for E {
    type Output = E;
    #[inline(always)]
    fn add(self, o: E) -> E {
        E(std::array::from_fn(|i| self.0[i] + o.0[i]))
    }
}
impl AddAssign for E {
    fn add_assign(&mut self, o: E) {
        *self = *self + o;
    }
}
impl Sub for E {
    type Output = E;
    #[inline(always)]
    fn sub(self, o: E) -> E {
        E(std::array::from_fn(|i| self.0[i] - o.0[i]))
    }
}
impl Mul<F> for E {
    type Output = E;
    #[inline(always)]
    fn mul(self, o: F) -> E {
        E(self.0.map(|x| x * o))
    }
}
impl Mul for E {
    type Output = E;
    #[inline]
    fn mul(self, o: E) -> E {
        // Coordinate i is Σ_j a_j·(coordinate i of X^j·b), with X⁶ = −X³ − 1 and X⁹ = 1.
        let [b0, b1, b2, b3, b4, b5] = o.0;
        let low = [b2, b1, b0, -b5, -b4, -b3, b5 - b2, b4 - b1];
        let high = [b5, b4, b3, b2 - b5, b1 - b4, b0 - b3, -b2, -b1];
        E(std::array::from_fn(|i| {
            let row = if i < 3 { &low } else { &high };
            let row = row[2 - i % 3..].first_chunk().expect("six");
            F::dot_product::<K>(&self.0, row)
        }))
    }
}
impl Sum for E {
    fn sum<I: Iterator<Item = E>>(it: I) -> E {
        it.fold(E::ZERO, E::add)
    }
}

pub fn dot(a: &[E], b: &[E]) -> E {
    a.iter().zip(b).map(|(&a, &b)| a * b).sum()
}
/// lo + x·(hi − lo).
#[inline(always)]
pub fn lerp(lo: E, hi: E, x: E) -> E {
    lo + x * (hi - lo)
}
/// Binds the leading variable of a table to x.
pub fn bind(t: &mut Vec<E>, x: E) {
    let half = t.len() / 2;
    for i in 0..half {
        t[i] = lerp(t[i], t[half + i], x);
    }
    t.truncate(half);
}
/// head·eq(x, ·), the first variable the leading bit.
pub fn eq_table(head: E, x: &[E]) -> Vec<E> {
    let mut t = vec![head];
    for &x in x {
        t = t.iter().flat_map(|&e| [e - e * x, e * x]).collect();
    }
    t
}
