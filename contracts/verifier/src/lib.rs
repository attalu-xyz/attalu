//! Verifier of one fixed circuit (`prover/src/lib.rs`) and one fixed configuration:
//! no circuit compiler, no R1CS object, no setup. `params.rs` is generated, and a
//! test of the prover checks that it belongs to that circuit.
//! Written by us for the proofs of Logos Blockchain's "prover C" (`prover/vendor/ORIGIN.md`). Not audited.
//!
//! Field elements are kept centred, |x| ≤ (p−1)/2, so eight products fit an
//! i64 and a reduction is one 64-bit remainder.
#![no_std]
extern crate alloc;
use alloc::{vec, vec::Vec};

mod hash;
#[rustfmt::skip]
pub mod params;
#[cfg(test)]
mod test;
pub use hash::{canonical, parent};
use params::*;

pub trait Sha {
    fn sha(&self, data: &[u8]) -> [u8; 32];
}

pub const P: i64 = 2130706433;
const H: i64 = (P - 1) / 2;
/// ≡ H (mod p) and above 8·H² + p.
const C: i64 = H + P * ((8 * H * H) / P + 2);

/// The centred residue of |x| ≤ 8·H² + p.
#[inline(always)]
fn red(x: i64) -> i32 {
    ((x as u64).wrapping_add(C as u64) % P as u64) as i32 - H as i32
}
#[inline(always)]
fn m(a: i32, b: i32) -> i64 {
    a as i64 * b as i64
}
fn centre(x: u32) -> i32 {
    if x as i64 > H { (x as i64 - P) as i32 } else { x as i32 }
}
fn canon(x: i32) -> u32 {
    if x < 0 { (x as i64 + P) as u32 } else { x as u32 }
}

pub type E = [i32; K];
pub type A = [i64; K];
pub const ZERO: E = [0; K];
pub const ONE: E = {
    let mut o = [0; K];
    o[0] = 1;
    o
};

/// The product of a and b, each coordinate within 8·H² + p.
#[inline(always)]
fn raw(a: &E, b: &E) -> A {
    let [a0, a1, a2, a3, a4, a5] = *a;
    let [b0, b1, b2, b3, b4, b5] = *b;
    let r6 = m(a1, b5) + m(a2, b4) + m(a3, b3) + m(a4, b2) + m(a5, b1);
    let r7 = m(a2, b5) + m(a3, b4) + m(a4, b3) + m(a5, b2);
    let r8 = m(a3, b5) + m(a4, b4) + m(a5, b3);
    [
        m(a0, b0) - r6 + m(a4, b5) + m(a5, b4),
        m(a0, b1) + m(a1, b0) - r7 + m(a5, b5),
        m(a0, b2) + m(a1, b1) + m(a2, b0) - r8,
        (m(a0, b3) + m(a1, b2) + m(a2, b1) + m(a3, b0)) % P - r6,
        (m(a0, b4) + m(a1, b3) + m(a2, b2) + m(a3, b1) + m(a4, b0)) % P - r7,
        (m(a0, b5) + m(a1, b4) + m(a2, b3) + m(a3, b2) + m(a4, b1) + m(a5, b0)) % P - r8,
    ]
}
#[inline(always)]
fn fin(a: A) -> E {
    a.map(red)
}
pub fn mul(a: &E, b: &E) -> E {
    fin(raw(a, b))
}
fn add(a: &E, b: &E) -> E {
    core::array::from_fn(|i| red(a[i] as i64 + b[i] as i64))
}
fn sub(a: &E, b: &E) -> E {
    core::array::from_fn(|i| red(a[i] as i64 - b[i] as i64))
}
/// acc += a·b, the accumulator kept within ±2p.
#[inline(always)]
fn mac(acc: &mut A, a: &E, b: &E) {
    let r = raw(a, b);
    for i in 0..K {
        acc[i] = (acc[i] + r[i] % P) % P;
    }
}
/// acc += a·x for a base element x.
#[inline(always)]
fn macb(acc: &mut A, a: &E, x: i32) {
    for i in 0..K {
        acc[i] = (acc[i] + m(a[i], x)) % P;
    }
}
fn wide(a: &E) -> A {
    a.map(i64::from)
}

/// eq(γ, ·)·head, the first variable the leading bit.
fn eq_table(head: &E, gamma: &[E]) -> Vec<E> {
    let mut t = vec![ZERO; 1 << gamma.len()];
    t[0] = *head;
    let mut n = 1;
    for g in gamma {
        for i in (0..n).rev() {
            let e = t[i];
            let one = mul(&e, g);
            t[2 * i] = sub(&e, &one);
            t[2 * i + 1] = one;
        }
        n *= 2;
    }
    t
}
/// Σ_j eq[j]·v[j·w + i] for each i < w.
fn fold(eq: &[E], v: &[E], w: usize) -> Vec<E> {
    (0..w)
        .map(|i| {
            let mut acc = [0i64; K];
            for (j, e) in eq.iter().enumerate() {
                mac(&mut acc, e, &v[j * w + i]);
            }
            fin(acc)
        })
        .collect()
}

/// The proof's bytes, read once from front to back.
struct R<'a>(&'a [u8]);
type O<T> = Option<T>;
impl<'a> R<'a> {
    fn take(&mut self, n: usize) -> O<&'a [u8]> {
        let (a, b) = self.0.split_at_checked(n)?;
        self.0 = b;
        Some(a)
    }
    /// n base elements, each below p, as bytes.
    fn elems(&mut self, n: usize) -> O<&'a [u8]> {
        let b = self.take(4 * n)?;
        (0..n).all(|i| (word(b, i) as i64) < P).then_some(b)
    }
    fn ext(&mut self) -> O<(&'a [u8], E)> {
        let b = self.elems(K)?;
        Some((b, ext(b, 0)))
    }
    /// A minimal LEB128 count.
    fn count(&mut self) -> O<usize> {
        let a = self.take(1)?[0] as usize;
        if a < 128 {
            return Some(a);
        }
        let b = self.take(1)?[0] as usize;
        (b > 0 && b < 128).then_some(a - 128 + 128 * b)
    }
}
#[inline(always)]
fn word(b: &[u8], i: usize) -> u32 {
    u32::from_le_bytes([b[4 * i], b[4 * i + 1], b[4 * i + 2], b[4 * i + 3]])
}
/// The extension element at word i of checked bytes.
fn ext(b: &[u8], i: usize) -> E {
    core::array::from_fn(|k| centre(word(b, i + k)))
}

/// Fiat–Shamir over SHA-256: absorb s' = H(0 ‖ s ‖ data), squeeze H(1 ‖ s ‖ ctr).
struct T<'a, S> {
    sha: &'a S,
    /// 0 ‖ s ‖ what is queued.
    buf: Vec<u8>,
    out: [u8; 32],
    at: usize,
    ctr: u32,
}
impl<S: Sha> T<'_, S> {
    fn put(&mut self, b: &[u8]) {
        self.buf.extend_from_slice(b);
    }
    fn base(&mut self) -> i32 {
        if self.buf.len() > 33 {
            let s = self.sha.sha(&self.buf);
            self.buf.truncate(1);
            self.buf.extend_from_slice(&s);
            self.at = 8;
            self.ctr = 0;
        }
        loop {
            if self.at == 8 {
                let mut b = [1u8; 37];
                b[1..33].copy_from_slice(&self.buf[1..]);
                b[33..].copy_from_slice(&self.ctr.to_le_bytes());
                self.out = self.sha.sha(&b);
                self.ctr += 1;
                self.at = 0;
            }
            let x = word(&self.out, self.at) & 0x7fff_ffff;
            self.at += 1;
            if (x as i64) < P {
                return centre(x);
            }
        }
    }
    fn ext(&mut self) -> E {
        core::array::from_fn(|_| self.base())
    }
    fn index(&mut self, bits: usize) -> usize {
        canon(self.base()) as usize & ((1 << bits) - 1)
    }
    fn pow(&mut self, r: &mut R, bits: usize) -> O<()> {
        let w = r.elems(1)?;
        if bits == 0 {
            return (word(w, 0) == 0).then_some(());
        }
        self.put(w);
        (self.index(bits) == 0).then_some(())
    }
    fn read(&mut self, r: &mut R) -> O<E> {
        let (b, e) = r.ext()?;
        self.put(b);
        Some(e)
    }
    /// The distinct leaves in order, and every query.
    fn queries(&mut self, s: &Stage) -> (Vec<usize>, Vec<usize>) {
        let q: Vec<usize> = (0..s.seed).map(|_| self.index(s.log_domain)).collect();
        let mut l: Vec<usize> = Vec::with_capacity(q.len());
        for &x in &q {
            let at = l.iter().position(|&y| y >= x).unwrap_or(l.len());
            if l.get(at) != Some(&x) {
                l.insert(at, x);
            }
        }
        (q, l)
    }
}

/// The opened columns of `leaves`, checked against `cap`; `extra` gives the
/// bytes a leaf holds between its row and its salt.
fn open<'a, S: Sha>(
    sha: &S,
    r: &mut R<'a>,
    cap: &[u8],
    s: &Stage,
    first: bool,
    leaves: &[usize],
    mut extra: impl FnMut(usize, &[u8], &mut Vec<u8>),
) -> O<Vec<&'a [u8]>> {
    let width = (if first { 1 } else { K }) << s.fold;
    if r.count()? != leaves.len() {
        return None;
    }
    let mut rows = Vec::with_capacity(leaves.len());
    let mut path: Vec<(usize, [u8; 32])> = Vec::with_capacity(leaves.len());
    let mut buf = Vec::with_capacity(4 * (width + K + SALT) + 1);
    for (k, &j) in leaves.iter().enumerate() {
        let row = r.elems(width)?;
        buf.clear();
        buf.push(2);
        buf.extend_from_slice(row);
        extra(k, row, &mut buf);
        buf.extend_from_slice(r.elems(SALT)?);
        path.push((j, sha.sha(&buf)));
        rows.push(row);
    }
    let mut siblings = r.count()?;
    let mut n = path.len();
    let mut b = [3u8; 65];
    for _ in s.cap_height..s.log_domain {
        let (mut k, mut out) = (0, 0);
        while k < n {
            let (i, node) = path[k];
            let (own, other) = if i % 2 == 0 { (1, 33) } else { (33, 1) };
            b[own..own + 32].copy_from_slice(&node);
            k += 1;
            if i % 2 == 0 && k < n && path[k].0 == i + 1 {
                b[33..].copy_from_slice(&path[k].1);
                k += 1;
            } else {
                siblings = siblings.checked_sub(1)?;
                b[other..other + 32].copy_from_slice(r.take(32)?);
            }
            path[out] = (i >> 1, sha.sha(&b));
            out += 1;
        }
        n = out;
    }
    (siblings == 0 && path[..n].iter().all(|(i, d)| cap[32 * i..32 * i + 32] == *d)).then_some(rows)
}

/// Σ_j eq[j]·row[j].
fn fold_row(eq: &[E], row: &[u8], first: bool) -> E {
    let mut acc = [0i64; K];
    for (j, e) in eq.iter().enumerate() {
        if first {
            macb(&mut acc, e, centre(word(row, j)));
        } else {
            mac(&mut acc, e, &ext(row, K * j));
        }
    }
    fin(acc)
}
/// shift·ω^x of a stage's domain.
fn point(s: &Stage, x: usize) -> i32 {
    let mut acc = 3;
    for i in (0..s.log_domain).rev() {
        acc = red(m(acc, if x >> i & 1 == 1 { s.omega[i] } else { 1 }));
    }
    acc
}

/// Walks the rows of Mᵀ backwards.
struct Walk<'a> {
    w: &'a [E],
    cells: &'a mut [E],
    state: [E; 24],
    one: A,
    /// 1 + ρ, ρ, ρ².
    s: [E; 3],
}
impl Walk<'_> {
    fn weight(&mut self) -> E {
        let (last, rest) = self.w.split_last().unwrap();
        self.w = rest;
        *last
    }
    fn sboxes(&mut self, lanes: usize) {
        let [ab, b, c] = self.s;
        let (n, nw) = (self.cells.len() - 2 * lanes, self.w.len() - 2 * lanes);
        let cells = core::mem::take(&mut self.cells);
        let (rest, mine) = cells.split_at_mut(n);
        let (w, wm) = self.w.split_at(nw);
        for l in 0..lanes {
            let (first, last) = (&wm[2 * l], &wm[2 * l + 1]);
            let mut x = raw(&c, first);
            for i in 0..K {
                x[i] = x[i] % P + last[i] as i64;
            }
            mine[2 * l] = fin(x);
            let mut y = raw(&c, last);
            for i in 0..K {
                y[i] = y[i] % P + self.state[l][i] as i64;
            }
            mine[2 * l + 1] = fin(y);
            let (u, v) = (raw(&ab, first), raw(&b, last));
            self.state[l] = core::array::from_fn(|i| red(u[i] % P + v[i] % P));
        }
        self.cells = rest;
        self.w = w;
    }
    fn external(&mut self) {
        for k in 0..K {
            let mut t = [0i64; 24];
            let mut sums = [0i64; 4];
            for b in 0..6 {
                let x: [i64; 4] = core::array::from_fn(|i| self.state[4 * b + i][k] as i64);
                let sum = x[0] + x[1] + x[2] + x[3];
                for i in 0..4 {
                    let y = sum + x[i] + 2 * x[(i + 3) % 4];
                    t[4 * b + i] = y;
                    sums[i] += y;
                }
            }
            for i in 0..24 {
                self.state[i][k] = red(t[i] + sums[i % 4]);
            }
        }
    }
    fn internal(&mut self) {
        for k in 0..K {
            let sum: i64 = self.state.iter().map(|x| x[k] as i64).sum();
            for (x, d) in self.state.iter_mut().zip(&DIAG) {
                x[k] = red(sum + m(x[k], *d));
            }
        }
    }
    fn constants(&mut self, c: &[i32]) {
        for (x, &c) in self.state.iter().zip(c) {
            macb(&mut self.one, x, c);
        }
    }
    fn permutation(&mut self) {
        for r in (0..4).rev() {
            self.external();
            self.sboxes(24);
            self.constants(&RC_FULL[4 + r]);
        }
        for c in RC_PARTIAL.iter().rev() {
            self.internal();
            self.sboxes(1);
            macb(&mut self.one, &self.state[0], *c);
        }
        for r in (0..4).rev() {
            self.external();
            self.sboxes(24);
            self.constants(&RC_FULL[r]);
        }
        self.external();
    }
    fn sponge(&mut self, digest: &[E], tag: &[i32; 8]) {
        self.state = [ZERO; 24];
        self.state[9..18].copy_from_slice(digest);
        self.permutation();
        macb(&mut self.one, &self.state[0], 7);
        for (x, &t) in self.state[1..9].iter().zip(tag) {
            macb(&mut self.one, x, t);
        }
    }
}

/// The public part Σ_i col(public_i)·x_i + col(1) and the variables' columns
/// of (A + ρB + ρ²C)ᵀ·w.
pub fn transposed(w: &[E], rho: &E, publics: &[i32]) -> (E, Vec<E>) {
    let r2 = mul(rho, rho);
    let mut vars = vec![ZERO; 1 << LOGW];
    let (head, rest) = vars.split_at_mut(6 + 10 * DEPTH);
    let (sk, head) = head.split_at_mut(6);
    let (sib, bits) = head.split_at_mut(9 * DEPTH);
    let mut input = [0i64; K];
    // Rows 0..9: nf = digest of call 0; rows 9..18: root = the last digest.
    let gate: Vec<E> = w[..18].iter().map(|x| mul(&r2, x)).collect();
    for i in 0..9 {
        macb(&mut input, &gate[i], -publics[9 + i]);
        macb(&mut input, &gate[9 + i], -publics[i]);
    }
    let mut k = Walk {
        w: &w[18..ROWS],
        cells: &mut rest[..CELLS],
        state: [ZERO; 24],
        one: [0; K],
        s: [add(&ONE, rho), *rho, r2],
    };
    let all = add(&k.s[0], &r2);
    let mut digest: Vec<E> = gate[9..].to_vec();
    for l in (0..DEPTH).rev() {
        k.state = [ZERO; 24];
        k.state[..9].copy_from_slice(&digest);
        k.state[9..18].copy_from_slice(&digest);
        k.permutation();
        let mut selector = [0i64; K];
        for i in (0..9).rev() {
            let w = k.weight();
            let (left, right) = (add(&k.state[i], &digest[i]), add(&k.state[9 + i], &digest[i]));
            let (b, c) = (mul(rho, &w), mul(&r2, &w));
            for j in 0..K {
                selector[j] += w[j] as i64;
            }
            sib[9 * l + i] = add(&right, &b);
            digest[i] = core::array::from_fn(|j| red(right[j] as i64 - b[j] as i64 - c[j] as i64));
            let cells = core::mem::take(&mut k.cells);
            let (rest, cell) = cells.split_at_mut(cells.len() - 1);
            cell[0] = core::array::from_fn(|j| red(left[j] as i64 - right[j] as i64 + c[j] as i64));
            k.cells = rest;
        }
        let w = k.weight();
        mac(&mut selector, &all, &w);
        bits[l] = fin(selector);
    }
    for (d, tag, public) in [(&digest[..], &TAG_LEAF, 19), (&gate[..9], &TAG_NF, 18)] {
        k.sponge(d, tag);
        for i in 0..6 {
            sk[i] = add(&sk[i], &k.state[9 + i]);
        }
        macb(&mut input, &k.state[15], publics[public]);
    }
    for i in 0..K {
        input[i] += k.one[i];
    }
    (fin(input), vars)
}

/// c0 + x(c1 + x·c2), c1 = target − 2c0 − c2.
fn next(c0: &E, c2: &E, target: &E, x: &E) -> E {
    let c1 = core::array::from_fn(|i| red(target[i] as i64 - 2 * c0[i] as i64 - c2[i] as i64));
    add(c0, &mul(x, &add(&c1, &mul(x, c2))))
}
fn dot(a: &[E], b: &[E], acc: &mut A) {
    a.iter().zip(b).for_each(|(a, b)| mac(acc, a, b));
}

/// Whether `proof` proves the ticket statement for `publics` (canonical
/// little-endian words).
pub fn verify<S: Sha>(sha: &S, publics: &[u8], proof: &[u8]) -> bool {
    publics.len() == 4 * PUBLICS && run(sha, publics, proof).is_some()
}
fn run<S: Sha>(sha: &S, publics: &[u8], proof: &[u8]) -> O<()> {
    let public: Vec<i32> = {
        let b = R(publics).elems(PUBLICS)?;
        (0..PUBLICS).map(|i| centre(word(b, i))).collect()
    };
    let r = &mut R(proof);
    let mut buf = Vec::with_capacity(8192);
    buf.push(0);
    buf.extend_from_slice(&STATE0);
    let t = &mut T { sha, buf, out: [0; 32], at: 8, ctr: 0 };
    t.put(publics);
    let mut cap = r.take(32 << STAGES[0].cap_height)?;
    t.put(cap);

    // The outer sumcheck.
    let nvar = LOGW + 1;
    let mut target = t.read(r)?;
    t.pow(r, POW_ZERO)?;
    let epsilon = t.ext();
    let beta: Vec<E> = (0..nvar).map(|_| t.ext()).collect();
    let mut alpha: Vec<E> = Vec::with_capacity(nvar);
    for j in 0..nvar {
        let mut s = [ZERO; 5];
        for x in &mut s {
            *x = t.read(r)?;
        }
        let mut a = t.ext();
        if j + 1 == nvar {
            let mut draws = 1;
            while a == ZERO || a == ONE {
                if draws == 8 {
                    return None;
                }
                a = t.ext();
                draws += 1;
            }
        }
        let c1 = core::array::from_fn(|i| {
            red(target[i] as i64 - 2 * s[0][i] as i64 - s[1..].iter().map(|x| x[i] as i64).sum::<i64>())
        });
        let mut acc = s[4];
        for c in [&s[3], &s[2], &s[1], &c1, &s[0]] {
            acc = add(&mul(&acc, &a), c);
        }
        target = acc;
        alpha.push(a);
    }
    let v = [t.read(r)?, t.read(r)?, t.read(r)?];
    t.pow(r, POW_BATCH)?;
    let rho = t.ext();
    let (r2, last) = (mul(&rho, &rho), alpha[nvar - 1]);
    let r3 = mul(&r2, &rho);

    // Its claim on the first oracle: rows are below 2^LOGW, so only the half
    // of eq(α, ·) with the last variable 0 is read.
    let weights = eq_table(&sub(&ONE, &last), &alpha[..LOGW]);
    let (inputs, main) = transposed(&weights, &rho, &public);
    let mut eq = epsilon;
    for (b, a) in beta.iter().zip(&alpha) {
        // βα + (1 − β)(1 − α) = 1 − α − β + 2αβ.
        let ab = mul(a, b);
        let f = core::array::from_fn(|i| red(ONE[i] as i64 - a[i] as i64 - b[i] as i64 + 2 * ab[i] as i64));
        eq = mul(&eq, &f);
    }
    let zero = sub(&target, &mul(&sub(&mul(&v[0], &v[1]), &v[2]), &eq));
    let mut acc = wide(&sub(&v[0], &inputs));
    mac(&mut acc, &rho, &v[1]);
    mac(&mut acc, &r2, &v[2]);
    mac(&mut acc, &r3, &zero);
    let mut value = fin(acc);

    let vanishing = sub(&mul(&last, &last), &last);
    let mut forms: Vec<E> = [ONE, rho, r2].iter().map(|x| mul(x, &vanishing)).collect();
    let mut powers = [ONE, ZERO, ZERO, ZERO, ZERO];
    for a in &alpha {
        let mut x = *a;
        for p in &mut powers[1..] {
            *p = add(p, &x);
            x = mul(&x, a);
        }
    }
    let mut tails = vec![r3];
    for a in alpha.iter().rev() {
        tails.push(mul(tails.last()?, a));
    }
    for tail in tails.iter().rev() {
        forms.extend(powers.iter().map(|p| mul(tail, p)));
    }
    let mut aux = vec![ZERO; STAGES[0].aux << STAGES[0].fold];
    for (i, x) in forms.iter().enumerate() {
        for j in 0..K {
            let mut theta = ZERO;
            theta[j] = 1;
            aux[K * i + j] = mul(x, &theta);
        }
    }
    let mut main = main;

    for (i, s) in STAGES.iter().enumerate() {
        let first = i == 0;
        // The stage's sumcheck; its folds are one combination by eq(γ, ·)·ε.
        let sum = t.read(r)?;
        let eps = t.ext();
        value = add(&sum, &mul(&value, &eps));
        let mut gamma = Vec::with_capacity(s.fold);
        let mut total = ZERO;
        for _ in 0..s.fold {
            let (c0, c2) = (t.read(r)?, t.read(r)?);
            t.pow(r, POW_FOLD)?;
            let g = t.ext();
            value = next(&c0, &c2, &value, &g);
            total = add(&total, &g);
            gamma.push(g);
        }
        let scaled = eq_table(&eps, &gamma);
        main = fold(&scaled, &main, s.main);
        aux = fold(&scaled, &aux, s.aux);
        let eq = eq_table(&ONE, &gamma);
        let mask: Vec<E> = if first {
            (0..2 * K)
                .map(|j| {
                    let mut theta = ZERO;
                    theta[j % K] = 1;
                    if j < K { theta } else { mul(&total, &theta) }
                })
                .collect()
        } else {
            vec![ONE, total]
        };

        if i + 1 == STAGES.len() {
            // The base case.
            let masked = t.read(r)?;
            t.pow(r, POW_BATCH)?;
            let g = t.ext();
            // main, aux, mask, seed.
            let all: Vec<E> = (0..s.main + s.aux + mask.len() + s.seed)
                .map(|_| t.read(r))
                .collect::<O<_>>()?;
            t.pow(r, POW_QUERY)?;
            let (_, leaves) = t.queries(s);
            let (d_main, rest) = all.split_at(s.main);
            let (d_aux, rest) = rest.split_at(s.aux);
            let (d_mask, d_seed) = rest.split_at(mask.len());
            let mut acc = [0i64; K];
            dot(&main, d_main, &mut acc);
            dot(&aux, d_aux, &mut acc);
            dot(&mask, d_mask, &mut acc);
            if fin(acc) != add(&masked, &mul(&value, &g)) {
                return None;
            }
            open(sha, r, cap, s, first, &leaves, |k, row, buf| {
                let x = point(s, leaves[k]);
                let mut acc = [0i64; K];
                for part in [d_aux, d_main, d_mask, d_seed] {
                    for c in part.iter().rev() {
                        for j in 0..K {
                            acc[j] = (acc[j] * x as i64 + c[j] as i64) % P;
                        }
                    }
                }
                let y = sub(&fin(acc), &mul(&fold_row(&eq, row, first), &g));
                y.iter().for_each(|&c| buf.extend_from_slice(&canon(c).to_le_bytes()));
            })?;
            return r.0.is_empty().then_some(());
        }

        // The switch to the next oracle.
        let next_cap = r.take(32 << STAGES[i + 1].cap_height)?;
        t.put(next_cap);
        t.pow(r, POW_OOD)?;
        let z = t.ext();
        let mut pad: Vec<E> = Vec::new();
        for _ in 0..8 {
            pad = (0..s.pad).map(|_| t.ext()).collect();
            if pad.iter().any(|x| *x != ZERO) {
                break;
            }
        }
        if pad.iter().all(|x| *x == ZERO) {
            return None;
        }
        let answer = t.read(r)?;
        t.pow(r, POW_QUERY)?;
        let (queries, leaves) = t.queries(s);
        t.pow(r, POW_BATCH)?;
        let rho = t.ext();
        let rows = open(sha, r, cap, s, first, &leaves, |_, _, _| ())?;
        cap = next_cap;

        let folds: Vec<E> = rows.iter().map(|x| fold_row(&eq, x, first)).collect();
        value = add(&value, &mul(&rho, &answer));
        let degree = s.seed + mask.len() + s.main + s.aux;
        let mut sums = vec![[0i64; K]; degree];
        let mut power = mul(&rho, &rho);
        for q in &queries {
            let at = leaves.iter().position(|l| l == q)?;
            value = add(&value, &mul(&power, &folds[at]));
            let h = point(s, *q) as i64;
            // |term| < p throughout.
            let mut term = wide(&power);
            for o in &mut sums {
                for j in 0..K {
                    o[j] += term[j];
                    term[j] = term[j] * h % P;
                }
            }
            power = mul(&power, &rho);
        }
        let (c_seed, rest) = sums.split_at(s.seed);
        let (c_mask, rest) = rest.split_at(mask.len());
        let (c_main, c_aux) = rest.split_at(s.main);
        let mut zp = rho;
        let mut combine = |ours: &[E], c: &[A]| -> Vec<E> {
            c.iter()
                .enumerate()
                .map(|(j, c)| {
                    let o = ours.get(j).unwrap_or(&ZERO);
                    let e = core::array::from_fn(|i| red(o[i] as i64 + zp[i] as i64 + c[i]));
                    zp = mul(&zp, &z);
                    e
                })
                .collect()
        };
        main = combine(&main, c_main);
        let mut a = combine(&aux, c_aux);
        a.extend(combine(&mask, c_mask));
        a.extend(combine(&[], c_seed));
        a.extend(pad.iter().map(|b| mul(&rho, b)));
        aux = a;
    }
    None
}
