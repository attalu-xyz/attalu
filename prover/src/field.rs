//! KoalaBear in Montgomery form and its extension F[X]/(X⁶ + X³ + 1).
//! Reductions are branch-free, because most operands are secret.
use std::iter::Sum;
use std::ops::{Add, AddAssign, Mul, Sub};
use verifier::params::K;

pub const P: u32 = verifier::P as u32;
/// p⁻¹ mod 2³², by Newton's iteration.
const P_INV: u32 = {
    let (mut x, mut i) = (1u32, 0);
    while i < 5 {
        x = x.wrapping_mul(2u32.wrapping_sub(P.wrapping_mul(x)));
        i += 1;
    }
    x
};
/// 2⁶⁴ mod p.
const R2: u64 = ((1u128 << 64) % P as u128) as u64;
/// The bound of what `redc` takes, itself a multiple of p.
const M: u64 = (P as u64) << 32;

/// x·2⁻³² mod p for x < M.
#[inline(always)]
fn redc(x: u64) -> u32 {
    let m = (x as u32).wrapping_mul(P_INV);
    let t = (m as u64 * P as u64) >> 32;
    let (r, under) = ((x >> 32) as u32).overflowing_sub(t as u32);
    r.wrapping_add(P & (under as u32).wrapping_neg())
}
/// a + b mod M for a, b < M: if the sum is below M, the difference wraps above it.
#[inline(always)]
fn add_wide(a: u64, b: u64) -> u64 {
    let s = a + b;
    s.min(s.wrapping_sub(M))
}

#[derive(Clone, Copy, Default, PartialEq, Eq, Debug)]
pub struct F(u32);
impl F {
    pub const ZERO: F = F(0);
    /// Any 32-bit word, reduced.
    pub fn new(x: u32) -> F {
        F(redc(x as u64 * R2))
    }
    pub fn from_centred(x: i32) -> F {
        F::new(x.wrapping_add((P as i32) & (x >> 31)) as u32)
    }
    pub fn canonical(self) -> u32 {
        redc(self.0 as u64)
    }
    pub fn bytes(self) -> [u8; 4] {
        self.canonical().to_le_bytes()
    }
}
impl Add for F {
    type Output = F;
    #[inline(always)]
    fn add(self, o: F) -> F {
        let s = self.0 + o.0;
        F(s.min(s.wrapping_sub(P)))
    }
}
impl Sub for F {
    type Output = F;
    #[inline(always)]
    fn sub(self, o: F) -> F {
        let d = self.0.wrapping_sub(o.0);
        F(d.min(d.wrapping_add(P)))
    }
}
impl Mul for F {
    type Output = F;
    #[inline(always)]
    fn mul(self, o: F) -> F {
        F(redc(self.0 as u64 * o.0 as u64))
    }
}
impl Sum for F {
    fn sum<I: Iterator<Item = F>>(it: I) -> F {
        it.fold(F::ZERO, F::add)
    }
}
pub fn powers(x: F) -> impl Iterator<Item = F> {
    std::iter::successors(Some(F::new(1)), move |y| Some(*y * x))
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
        e.0[i] = F::new(1);
        e
    }
    /// The verifier's representation.
    pub fn from_centred(x: [i32; K]) -> E {
        E(x.map(F::from_centred))
    }
    pub fn centred(self) -> [i32; K] {
        self.0.map(centred)
    }
}
/// The residue of least absolute value, as the verifier keeps it.
pub fn centred(x: F) -> i32 {
    let x = x.canonical();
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
        let mut c = [0u64; 2 * K - 1];
        for i in 0..K {
            for j in 0..K {
                c[i + j] = add_wide(c[i + j], self.0[i].0 as u64 * o.0[j].0 as u64);
            }
        }
        // X⁶ = −X³ − 1 and X⁹ = 1.
        let sub = |a, b| add_wide(a, M - b);
        E([
            add_wide(sub(c[0], c[6]), c[9]),
            add_wide(sub(c[1], c[7]), c[10]),
            sub(c[2], c[8]),
            sub(c[3], c[6]),
            sub(c[4], c[7]),
            sub(c[5], c[8]),
        ]
        .map(|x| F(redc(x))))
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
