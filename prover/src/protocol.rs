//! The proof, in the order in which the verifier reads it.
//!
//! # Why it reveals nothing beyond the statement
//!
//! Given the challenges, every value sent is an affine function of the masks (one
//! exception below). The families of [`Masks`] are independent and uniform, and each
//! is the first to touch its own group of sent values. So the map from masks to sent
//! values is block triangular, and if each diagonal block has full rank, all sent
//! values together are uniform whatever the witness is. A simulator draws them at
//! random, computes the values which the verifier's equations fix, and programs the
//! hash. The groups, in the triangular order:
//!
//! 1. `v`, the three evaluations: v_i = (value of the secret) + m_i·(x² − x) with x
//!    the last challenge. The verifier refuses x ∈ {0, 1}, so m_i makes v_i uniform.
//!    On the hypercube x² − x = 0, so the masks do not change the statement.
//! 2. The outer sumcheck: its sum and 15·5 coefficients, 76 elements. They are those
//!    of the real polynomial plus those of g(x) = Σ_t Π_{i≥t} x_i · (m_t0 + Σ_{d=1..4}
//!    m_td Σ_i x_i^d), 80 fresh coefficients. The m_i of (1) enter the last round
//!    also quadratically; that is the exception, and g hides it. g(α) is no further
//!    value: v and the last claim fix it.
//! 3. Each stage's sumcheck: its sum and two coefficients per variable (11 and 5
//!    elements), hidden by s₀(x) + (Σx_i)·s₁(x) with multilinear s₀, s₁: 64 and 8
//!    fresh coefficients.
//! 4. Opened rows: every row is a polynomial whose lowest `seed` coefficients are
//!    fresh. There are at most `seed` queries, at distinct non-zero points, so the
//!    opened values are the secret part plus an invertible Vandermonde map of seeds.
//! 5. The out-of-domain answer: plus Σ b_i·pad_i, where the verifier refuses b = 0.
//! 6. The base case sends d = r + g·f for the folded message f and a fresh row r of
//!    the same length, so d is uniform. `masked` and the opened r(x) follow from d,
//!    f's claim and the opened rows.
//! 7. Unopened leaves are hashed with a fresh salt of 5 elements (155 bits), so in the
//!    random oracle model their hashes are random strings to who does not guess it.
//!
//! What later messages take over from a family (the second oracle holds the folded
//! masks and seeds of the first) is again hidden by later families: 3 to 6.
//!
//! The tests compute the rank of every block on the code below. For (1), (4), (5) and
//! (6) the rank is full for all challenges the verifier accepts. For (2) and (3) it is
//! a minor that is a non-zero polynomial in the challenges, as a point where it does
//! not vanish shows, so it fails for a fraction of about degree/p⁶ of them.
//!
//! Argued only, not proved: the step from uniform sent values to zero knowledge of the
//! hashed protocol (random oracle, programming), and that SHA-256 in counter mode gives
//! uniform masks. Nothing hides how long the prover takes. The arithmetic on secrets has
//! no branch or table index that depends on them, but neither compiler nor browser
//! promises constant time, and secrets are not wiped from memory.
use crate::circuit::centred_publics;
use crate::commit::Oracle;
use crate::field::*;
use crate::masks::{Masks, OUTER, ROUND};
use crate::transcript::Transcript;
use p3_field::PrimeCharacteristicRing;
use verifier::params::*;

/// The second stage's rows, then the row of the base case.
const LAST_ROWS: usize = 5;
const _: () = assert!(STAGES.len() == 2 && LAST_ROWS == (1 << STAGES[1].fold) + 1);

pub fn prove(
    z: &[F],
    rows: [Vec<F>; 3],
    publics: &[F; PUBLICS],
    masks: &Masks,
    t: &mut Transcript,
) -> Result<(), String> {
    let [s, l] = &STAGES;

    // First oracle: 32 rows of [seed | round mask | witness | auxiliary].
    let auxiliary = [&masks.evaluations[..], &masks.outer].concat();
    let message = |j| {
        let parts: [(&[F], usize); 4] = [
            (&masks.seeds[0], s.seed),
            (&masks.rounds[0], ROUND),
            (z, s.main),
            (&auxiliary, s.aux),
        ];
        parts
            .into_iter()
            .flat_map(move |(v, n)| &v[n * j..][..n])
            .copied()
    };
    let message: Vec<Vec<F>> = (0..1 << s.fold).map(|j| message(j).collect()).collect();
    let oracle = Oracle::commit(t, s, &interleave(&message), message.len(), &masks.salts[0]);

    let evaluations = exts(&masks.evaluations);
    let (alpha, rho) = outer(rows, &evaluations, &exts(&masks.outer), t)?;
    let weights = outer_weights(&alpha, rho, publics);
    let message = message
        .iter()
        .map(|r| r.iter().map(|&x| x.into()).collect())
        .collect();
    let fold = sumcheck(t, s, message, weights)?;

    // Second oracle: the folded message, reordered, with a pad; and the base case's row.
    let order = order(s);
    let pad = exts(&masks.pad);
    let next: Vec<E> = order
        .iter()
        .map(|&e| fold.message[e])
        .chain(pad.iter().copied())
        .collect();
    let (seeds, rounds, base) = (
        exts(&masks.seeds[1]),
        exts(&masks.rounds[1]),
        exts(&masks.base),
    );
    let mut message = split(l, &next, &seeds, &rounds);
    message.push(base);
    let words: Vec<Vec<F>> = message
        .iter()
        .flat_map(|r| (0..K).map(|k| r.iter().map(|e| e.0[k]).collect()))
        .collect();
    let last = Oracle::commit(t, l, &interleave(&words), K * LAST_ROWS, &masks.salts[1]);
    let base = message.pop().expect("the row just pushed");

    // The switch: one value at z, the first oracle's openings, and all claims combined.
    t.grind(POW_OOD)?;
    let z = t.challenge();
    let b = nonzero(
        || (0..s.pad).map(|_| t.challenge()).collect::<Vec<_>>(),
        |b| b.iter().any(|x| *x != E::ZERO),
    )?;
    let mut ood: Vec<E> = std::iter::successors(Some(E::one()), |x| Some(*x * z))
        .take(order.len())
        .collect();
    ood.extend(b);
    t.send(dot(&ood, &next));
    t.grind(POW_QUERY)?;
    let queries: Vec<usize> = (0..s.seed).map(|_| t.index(s.log_domain)).collect();
    t.grind(POW_BATCH)?;
    let rho = t.challenge();
    oracle.open(&mut t.proof, distinct(&queries), 1 << s.fold);

    let mut claims = fold.weights;
    let mut power = rho * rho;
    for &q in &queries {
        for (w, h) in claims.iter_mut().zip(point(s, q).powers()) {
            *w += power * h;
        }
        power = power * rho;
    }
    let claims = order.iter().map(|&e| claims[e]).chain(vec![E::ZERO; s.pad]);
    let weights: Vec<E> = claims.zip(ood).map(|(w, x)| w + rho * x).collect();
    let nothing = vec![E::ZERO; seeds.len()];
    let fold = sumcheck(t, l, message, split(l, &weights, &nothing, &nothing))?;

    // The base case.
    t.send(dot(&fold.weights, &base));
    t.grind(POW_BATCH)?;
    let g = t.challenge();
    for e in self::order(l) {
        t.send(base[e] + g * fold.message[e]);
    }
    t.grind(POW_QUERY)?;
    let queries: Vec<usize> = (0..l.seed).map(|_| t.index(l.log_domain)).collect();
    // The verifier computes the last row's values itself.
    last.open(&mut t.proof, distinct(&queries), K << l.fold);
    Ok(())
}

/// Coefficient e of row i at e·(number of rows) + i.
fn interleave(rows: &[Vec<F>]) -> Vec<F> {
    (0..rows[0].len())
        .flat_map(|e| rows.iter().map(move |r| r[e]))
        .collect()
}
/// Words of round mask in a row's coefficients: two extension elements, which the
/// first oracle holds as base-field words.
fn round_words(s: &Stage) -> usize {
    if s.fold == STAGES[0].fold {
        ROUND
    } else {
        ROUND / K
    }
}
/// The coefficients of a row, in the order in which the verifier lists a message:
/// main, auxiliary, round mask, seed.
fn order(s: &Stage) -> Vec<usize> {
    let main = s.seed + round_words(s);
    (main..main + s.main + s.aux)
        .chain(s.seed..main)
        .chain(0..s.seed)
        .collect()
}
/// Rows [seed | round mask | main | auxiliary] of a stage from a message main ‖ auxiliary.
fn split(s: &Stage, message: &[E], seeds: &[E], rounds: &[E]) -> Vec<Vec<E>> {
    let (main, aux) = message.split_at(s.main << s.fold);
    let part = |v: &[E], n: usize, j: usize| v[n * j..][..n].to_vec();
    (0..1 << s.fold)
        .map(|j| {
            let masks = [part(seeds, s.seed, j), part(rounds, round_words(s), j)];
            [masks.concat(), part(main, s.main, j), part(aux, s.aux, j)].concat()
        })
        .collect()
}
/// 3·ω^x.
fn point(s: &Stage, x: usize) -> F {
    let bits = (0..s.log_domain).filter(|i| x >> i & 1 == 1);
    bits.fold(F::new(3), |acc, i| acc * from_centred(s.omega[i]))
}
fn distinct(queries: &[usize]) -> Vec<usize> {
    let mut leaves = queries.to_vec();
    leaves.sort_unstable();
    leaves.dedup();
    leaves
}
/// The verifier redraws a forbidden challenge seven times and then refuses. That has
/// probability below 2⁻¹⁰⁰⁰, so there is no restart: the caller's next call draws new masks.
fn nonzero<T>(mut draw: impl FnMut() -> T, good: impl Fn(&T) -> bool) -> Result<T, String> {
    (0..8)
        .map(|_| draw())
        .find(good)
        .ok_or("unlucky challenges, try again".into())
}

/// Coefficients of a product.
fn product(a: &[E], b: &[E]) -> Vec<E> {
    let mut c = vec![E::ZERO; a.len() + b.len() - 1];
    for (i, &x) in a.iter().enumerate() {
        for (j, &y) in b.iter().enumerate() {
            c[i + j] += x * y;
        }
    }
    c
}

/// The mask polynomial g of the outer sumcheck, partly bound. `m[t]` are the
/// coefficients of tail t.
struct OuterMask<'a> {
    m: Vec<&'a [E]>,
    /// `Σ_{t≤j} α_t…α_{j−1}·m[t]`.
    started: [E; 5],
    /// Σ_{i<j} α_i^d.
    sums: [E; 5],
}
impl OuterMask<'_> {
    /// Σ g(α, X, x) over the boolean x of the variables after j.
    fn round(&self, j: usize) -> [E; 6] {
        let n = LOGW + 1;
        // The mᵗ-combination with Σ_i x_i^d = sums[d] + ones for d ≥ 1, without X.
        let at = |m: &[E], ones: usize| {
            m[0] + (1..5)
                .map(|d| m[d] * (self.sums[d] + (ones as u32).into()))
                .sum()
        };
        let mut h = [E::ZERO; 6];
        // A tail that has started needs every later variable to be 1.
        h[1] += at(&self.started, n - 1 - j);
        for d in 1..5 {
            h[d + 1] += self.started[d];
        }
        // One that starts at t leaves t − j − 1 variables free: half of them are 1.
        for t in j + 1..=n {
            let (free, m) = (t - j - 1, self.m[t]);
            let count = F::new(1 << free);
            h[0] += at(m, n - t) * count;
            if free > 0 {
                h[0] += m[1..].iter().copied().sum::<E>() * F::new((free as u32) << (free - 1));
            }
            for d in 1..5 {
                h[d] += m[d] * count;
            }
        }
        h
    }
    fn bind(&mut self, j: usize, a: E) {
        let mut power = E::one();
        for d in 0..5 {
            self.started[d] = self.started[d] * a + self.m[j + 1][d];
            self.sums[d] += power;
            power = power * a;
        }
    }
}

/// Σ_x eq(β, x)·(a(x)b(x) − c(x))·ε + g(x) = Σ_x g(x) over 15 variables. The last one is
/// 0 on every row; it only carries the masks of a, b and c.
/// Returns the point and the challenge that joins the three evaluations.
fn outer(
    rows: [Vec<F>; 3],
    masks: &[E],
    g: &[E],
    t: &mut Transcript,
) -> Result<(Vec<E>, E), String> {
    let m: Vec<&[E]> = g[..OUTER].chunks(5).collect();
    let started = m[0].try_into().expect("five");
    let mut g = OuterMask {
        m,
        started,
        sums: [E::ZERO; 5],
    };
    let h = g.round(0);
    t.send(h[0] + h.into_iter().sum());
    t.grind(POW_ZERO)?;
    let mut head = t.challenge();
    let beta: Vec<E> = (0..=LOGW).map(|_| t.challenge()).collect();

    let mut tables = rows.map(|mut r| {
        r.resize(1 << LOGW, F::ZERO);
        r.into_iter().map(E::from).collect::<Vec<E>>()
    });
    let mut alpha = Vec::with_capacity(LOGW + 1);
    for j in 0..=LOGW {
        let [a, b, c] = &tables;
        let inner = if j < LOGW {
            // Σ eq·(ab − c) as a quadratic in this variable.
            let half = a.len() / 2;
            let mut q = [E::ZERO; 3];
            let eq = eq_table(E::one() - beta[LOGW], &beta[j + 1..LOGW]);
            for (i, &w) in eq.iter().enumerate() {
                let (a0, b0, c0) = (a[i], b[i], c[i]);
                let (a1, b1, c1) = (a[half + i] - a0, b[half + i] - b0, c[half + i] - c0);
                q[0] += w * (a0 * b0 - c0);
                q[1] += w * (a0 * b1 + a1 * b0 - c1);
                q[2] += w * (a1 * b1);
            }
            q.to_vec()
        } else {
            // (1 − X)·y + m·(X² − X).
            let line = |y: E, m: E| [y, E::ZERO - y - m, m];
            let (a, b) = (line(a[0], masks[0]), line(b[0], masks[1]));
            let mut q = product(&a, &b);
            for (q, c) in q.iter_mut().zip(line(c[0], masks[2])) {
                *q = *q - c;
            }
            q
        };
        let eq = [E::one() - beta[j], beta[j] + beta[j] - E::one()];
        let mut h = g.round(j);
        for (h, x) in h.iter_mut().zip(product(&eq, &inner)) {
            *h += head * x;
        }
        // The verifier gets the coefficient of X from the claim.
        for i in [0, 2, 3, 4, 5] {
            t.send(h[i]);
        }
        let a = match j {
            LOGW => nonzero(|| t.challenge(), |a| *a != E::ZERO && *a != E::one())?,
            _ => t.challenge(),
        };
        alpha.push(a);
        head = head * (eq[0] + eq[1] * a);
        if j < LOGW {
            g.bind(j, a);
            tables.iter_mut().for_each(|x| bind(x, a));
        }
    }
    let x = alpha[LOGW];
    for (table, &m) in tables.iter().zip(masks) {
        t.send(table[0] - x * table[0] + m * (x * x - x));
    }
    t.grind(POW_BATCH)?;
    Ok((alpha, t.challenge()))
}

/// The joined claim v₀ + ρv₁ + ρ²v₂ + ρ³g(α) as weights on the first oracle's rows.
fn outer_weights(alpha: &[E], rho: E, publics: &[F; PUBLICS]) -> Vec<Vec<E>> {
    let s = &STAGES[0];
    let x = alpha[LOGW];
    let eq: Vec<_> = eq_table(E::one() - x, &alpha[..LOGW])
        .into_iter()
        .map(E::centred)
        .collect();
    let (_, main) = verifier::transposed(&eq, &rho.centred(), &centred_publics(publics));

    let r2 = rho * rho;
    let mut aux: Vec<E> = [E::one(), rho, r2].map(|r| r * (x * x - x)).to_vec();
    let mut sums = [E::ZERO; 5];
    sums[0] = E::one();
    for &a in alpha {
        let mut power = a;
        for s in &mut sums[1..] {
            *s += power;
            power = power * a;
        }
    }
    for t in 0..=alpha.len() {
        let tail = alpha[t..].iter().fold(r2 * rho, |acc, &a| acc * a);
        aux.extend(sums.map(|s| tail * s));
    }
    // An extension element is six words of the message.
    let mut aux: Vec<E> = aux
        .iter()
        .flat_map(|&w| (0..K).map(move |k| w * E::basis(k)))
        .collect();
    aux.resize(s.aux << s.fold, E::ZERO);
    let mut message: Vec<E> = main.into_iter().map(E::from_centred).collect();
    message.extend(aux);
    let nothing = vec![E::ZERO; s.seed << s.fold];
    split(s, &message, &nothing, &nothing)
}

struct Fold {
    message: Vec<E>,
    weights: Vec<E>,
}
/// Proves Σ_j ⟨weights_j, message_j⟩ and folds the rows into one.
fn sumcheck(
    t: &mut Transcript,
    s: &Stage,
    mut message: Vec<Vec<E>>,
    mut weights: Vec<Vec<E>>,
) -> Result<Fold, String> {
    let words = round_words(s) / 2;
    let main = s.seed + 2 * words;
    // The mask s₀(x) + (Σx_i)·s₁(x); s_k(j) is in row j, one word per coordinate or whole.
    let mut masks = [0, 1].map(|k| -> Vec<E> {
        let at = s.seed + k * words;
        message
            .iter()
            .map(|r| (0..words).map(|i| r[at + i] * E::basis(i)).sum())
            .collect()
    });
    let ones = |j: usize| E::from(j.count_ones());
    t.send(
        (0..message.len())
            .map(|j| masks[0][j] + ones(j) * masks[1][j])
            .sum(),
    );
    let epsilon = t.challenge();

    let mut total = E::ZERO;
    for _ in 0..s.fold {
        let half = message.len() / 2;
        let (mut c0, mut c2) = (E::ZERO, E::ZERO);
        for j in 0..half {
            for i in main..message[0].len() {
                let (m, w) = (message[j][i], weights[j][i]);
                c0 += m * w;
                c2 += (message[half + j][i] - m) * (weights[half + j][i] - w);
            }
        }
        (c0, c2) = (c0 * epsilon, c2 * epsilon);
        for j in 0..half {
            c0 += masks[0][j] + (total + ones(j)) * masks[1][j];
            c2 += masks[1][half + j] - masks[1][j];
        }
        t.send(c0);
        t.send(c2);
        t.grind(POW_FOLD)?;
        let x = t.challenge();
        total += x;
        for table in [&mut message, &mut weights] {
            let hi = table.split_off(half);
            for (lo, hi) in table.iter_mut().flatten().zip(hi.iter().flatten()) {
                *lo = lerp(*lo, *hi, x);
            }
        }
        masks.iter_mut().for_each(|m| bind(m, x));
    }
    let mut weights = weights.remove(0);
    weights.iter_mut().for_each(|w| *w = *w * epsilon);
    for i in 0..words {
        weights[s.seed + i] = E::basis(i);
        weights[s.seed + words + i] = total * E::basis(i);
    }
    Ok(Fold {
        message: message.remove(0),
        weights,
    })
}
