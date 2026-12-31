//! The hash of the vault's tree: Jive over Poseidon2 on 24 KoalaBear elements, the
//! same function the circuit proves.
use crate::{canon, centre, m, params::*, red, word};

/// The MDS-like layer of the full rounds.
fn external(s: &mut [i32; 24]) {
    let mut t = [0i64; 24];
    let mut sums = [0i64; 4];
    for b in 0..6 {
        let x: [i64; 4] = core::array::from_fn(|i| s[4 * b + i] as i64);
        let sum = x[0] + x[1] + x[2] + x[3];
        for i in 0..4 {
            t[4 * b + i] = sum + x[i] + 2 * x[(i + 1) % 4];
            sums[i] += t[4 * b + i];
        }
    }
    for i in 0..24 {
        s[i] = red(t[i] + sums[i % 4]);
    }
}
/// (x + c)³. |x + c| < p, so its square is below 8·H².
fn cube(x: i32, c: i32) -> i32 {
    let a = x + c;
    red(m(red(m(a, a)), a))
}
fn full(s: &mut [i32; 24], rounds: &[[i32; 24]]) {
    for rc in rounds {
        for (x, c) in s.iter_mut().zip(rc) {
            *x = cube(*x, *c);
        }
        external(s);
    }
}
fn permute(s: &mut [i32; 24]) {
    external(s);
    full(s, &RC_FULL[..4]);
    for &c in &RC_PARTIAL {
        s[0] = cube(s[0], c);
        let sum: i64 = s.iter().map(|&x| x as i64).sum();
        for (x, &d) in s.iter_mut().zip(&DIAG) {
            *x = red(sum + m(*x, d));
        }
    }
    full(s, &RC_FULL[4..]);
}

/// Whether every word is below p, so that a value has only one encoding.
pub fn canonical(b: &[u8; 36]) -> bool {
    (0..9).all(|i| (word(b, i) as i64) < crate::P)
}
/// The parent of two canonical nodes.
pub fn parent(left: &[u8; 36], right: &[u8; 36]) -> [u8; 36] {
    let mut x = [0; 24];
    for i in 0..9 {
        x[i] = centre(word(left, i));
        x[9 + i] = centre(word(right, i));
    }
    let mut y = x;
    permute(&mut y);
    let mut out = [0; 36];
    for i in 0..9 {
        let sum = [x[i], y[i], x[9 + i], y[9 + i]].iter().map(|&v| v as i64).sum();
        out[4 * i..4 * i + 4].copy_from_slice(&canon(red(sum)).to_le_bytes());
    }
    out
}
