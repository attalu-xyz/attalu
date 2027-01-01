use crate::field::*;
use crate::masks::{Masks, Rng};
use crate::transcript::{Transcript, sha};
use crate::{
    DEPTH, Witness, Words, bytes, circuit, elements, field, leaf, nullifier, parent, protocol,
    prove, witness,
};
use p3_field::{PrimeCharacteristicRing, PrimeField32};
use std::collections::HashSet;
use verifier::params::{CELLS, K, LOGW, PUBLICS, ROWS, SALT, STAGES};

struct Host;
impl verifier::Sha for Host {
    fn sha(&self, d: &[u8]) -> [u8; 32] {
        sha(d)
    }
}
fn accepts(publics: &[u8], proof: &[u8]) -> bool {
    verifier::verify(&Host, publics, proof)
}
fn rng(seed: u32) -> Rng {
    Rng::new(&[0; 32], &[F::new(seed)], &[])
}
fn words(rng: &mut Rng) -> Words {
    bytes(&[(); 9].map(|()| rng.element())).try_into().unwrap()
}
fn siblings(rng: &mut Rng) -> Vec<Words> {
    (0..DEPTH).map(|_| words(rng)).collect()
}
fn sample() -> Witness {
    let r = &mut rng(1);
    witness(&[9; 24], 0xdead_beef, &siblings(r), &words(r)).unwrap()
}

// The statement.

#[test]
fn accepted_and_bound_to_every_public_word() {
    let r = &mut rng(2);
    for (i, index) in [0, 1, 0b1011, u32::MAX].into_iter().enumerate() {
        let sk = [
            [0; 24],
            [1; 24],
            [0xff; 24],
            std::array::from_fn(|j| j as u8),
        ][i];
        let (path, ctx) = (siblings(r), words(r));
        let (publics, proof) = prove(&sk, index, &path, &ctx).unwrap();
        assert!(accepts(&publics, &proof), "index {index}");

        let root = path.iter().enumerate().fold(leaf(&sk), |node, (l, s)| {
            let (a, b) = if index >> l & 1 == 1 {
                (s, &node)
            } else {
                (&node, s)
            };
            parent(a, b).unwrap()
        });
        let ends = [[1, 0, 0, 0], [0; 4]].concat();
        assert_eq!(
            publics[..],
            [&root[..], &nullifier(&sk), &ends, &ctx].concat()
        );
        for w in 0..PUBLICS {
            let mut other = publics;
            let x: [F; 1] = elements(&publics[4 * w..][..4]);
            other[4 * w..][..4].copy_from_slice(&field::bytes(x[0] + F::ONE));
            assert!(!accepts(&other, &proof), "public word {w}");
        }
    }
}

#[test]
fn known_tree() {
    let json: String = include_str!("../../web/src/vault/prover/tree.vectors.json")
        .split_whitespace()
        .collect();
    let hashes = |s: &str| -> Vec<Words> {
        let hex =
            |h: &str| std::array::from_fn(|i| u8::from_str_radix(&h[2 * i..][..2], 16).unwrap());
        s.split('"').filter(|x| x.len() == 72).map(hex).collect()
    };
    let (leaves, cases) = json.split_once("\"cases\"").unwrap();
    let leaves = hashes(leaves);
    assert_eq!(leaves.len(), 35);
    for (i, l) in leaves.iter().enumerate() {
        assert_eq!(*l, leaf(&[i as u8; 24]), "leaf {i}");
    }
    let mut proved = 0;
    for case in cases.split("\"count\":").skip(1) {
        let index = case
            .split("\"index\":")
            .nth(1)
            .unwrap()
            .split(',')
            .next()
            .unwrap();
        let index: u32 = index.parse().unwrap();
        let hashes = hashes(case);
        if hashes.len() == 1 + DEPTH {
            let (publics, proof) =
                prove(&[index as u8; 24], index, &hashes[1..], &[0; 36]).unwrap();
            assert_eq!(publics[..36], hashes[0], "root of leaf {index}");
            assert!(accepts(&publics, &proof));
            proved += 1;
        }
    }
    assert_eq!(proved, 7);
}

#[test]
fn bad_input_is_an_error() {
    let (good, high) = ([0; 36], [0xff; 36]);
    let path = [good; DEPTH + 1];
    for n in [0, DEPTH - 1, DEPTH + 1] {
        assert!(prove(&[1; 24], 0, &path[..n], &good).is_err());
    }
    let mut p = [0; 36];
    p[32..].copy_from_slice(&P.to_le_bytes());
    for bad in [high, p] {
        assert!(prove(&[1; 24], 0, &path[..DEPTH], &bad).is_err());
        let mut path = path;
        path[31] = bad;
        assert!(prove(&[1; 24], 0, &path[..DEPTH], &good).is_err());
        assert!(parent(&bad, &good).is_err() && parent(&good, &bad).is_err());
    }
}

// The circuit.

fn satisfied(z: &mut [F], publics: &mut [F; PUBLICS]) -> bool {
    let [a, b, c] = circuit::rows(z, publics, false);
    assert_eq!([a.len(), b.len(), c.len()], [ROWS; 3]);
    a.iter().zip(&b).zip(&c).all(|((&a, &b), &c)| a * b == c)
}

#[test]
fn every_variable_and_public_is_constrained() {
    let Witness {
        mut publics, mut z, ..
    } = sample();
    assert!(satisfied(&mut z, &mut publics));
    let used = circuit::BITS + DEPTH + CELLS;
    for i in 0..used {
        let old = z[i];
        z[i] = old + F::new(1);
        assert!(!satisfied(&mut z, &mut publics), "variable {i}");
        if (circuit::BITS..circuit::BITS + DEPTH).contains(&i) {
            z[i] = F::new(1) - old;
            assert!(!satisfied(&mut z, &mut publics), "bit {i}");
        }
        z[i] = old;
    }
    // The context, words 20 and up, is bound by the transcript only.
    for i in 0..20 {
        let old = publics[i];
        publics[i] = old + F::new(1);
        assert!(!satisfied(&mut z, &mut publics), "public {i}");
        publics[i] = old;
    }
}

#[test]
fn rows_are_the_transpose_of_the_verifiers() {
    let r = &mut rng(3);
    for _ in 0..5 {
        let mut z: Vec<F> = (0..1 << LOGW).map(|_| r.element()).collect();
        let mut publics = [(); PUBLICS].map(|()| r.element());
        let mut ext = || E([(); K].map(|()| r.element()));
        let (w, rho): (Vec<E>, E) = ((0..1 << LOGW).map(|_| ext()).collect(), ext());
        let [a, b, c] = circuit::rows(&mut z, &mut publics, false);
        let row = |i: usize| E::from(a[i]) + rho * b[i] + rho * rho * c[i];
        let centred: Vec<_> = w.iter().map(|e| e.centred()).collect();
        let publics = circuit::centred_publics(&publics);
        let (one, columns) = verifier::transposed(&centred, &rho.centred(), &publics);
        let theirs: E = columns
            .iter()
            .zip(&z)
            .map(|(&e, &z)| E::from_centred(e) * z)
            .sum();
        let ours: E = (0..ROWS).map(|i| w[i] * row(i)).sum();
        assert_eq!(ours, E::from_centred(one) + theirs);
    }
}

#[test]
fn field_agrees_with_the_verifiers() {
    let r = &mut rng(4);
    let edge = [0, 1, P / 2, P / 2 + 1, P - 1].map(F::new);
    for i in 0..10_000 {
        let mut e = || {
            E([(); K].map(|()| {
                if i < 5000 {
                    edge[r.element().as_canonical_u32() as usize % 5]
                } else {
                    r.element()
                }
            }))
        };
        let (a, b) = (e(), e());
        assert_eq!((a * b).centred(), verifier::mul(&a.centred(), &b.centred()));
        assert_eq!(E::from_centred(a.centred()), a);
    }
    for x in [0, 1, P - 1, P, P + 1, 2 * P - 1, 2 * P, 2 * P + 1, u32::MAX] {
        assert_eq!(F::new(x).as_canonical_u32(), x % P);
    }
}

// The masks.

const FAMILIES: [&str; 10] = [
    "evaluations",
    "outer",
    "rounds 0",
    "seeds 0",
    "pad",
    "rounds 1",
    "seeds 1",
    "base",
    "salts 0",
    "salts 1",
];
/// The families in the order of the argument in `protocol`; group g hides behind g.
fn family(m: &mut Masks, i: usize) -> &mut Vec<F> {
    let [r0, r1] = &mut m.rounds;
    let [s0, s1] = &mut m.seeds;
    let [salt0, salt1] = &mut m.salts;
    [
        &mut m.evaluations,
        &mut m.outer,
        r0,
        s0,
        &mut m.pad,
        r1,
        s1,
        &mut m.base,
        salt0,
        salt1,
    ]
    .into_iter()
    .nth(i)
    .unwrap()
}

/// The sent values that each family has to hide, then the opened salts of each stage
/// and the two roots.
struct Sent {
    groups: [Vec<F>; 10],
    roots: [Vec<u8>; 2],
}
struct Reader<'a>(&'a [u8]);
impl Reader<'_> {
    fn skip(&mut self, n: usize) -> Vec<u8> {
        let (a, b) = self.0.split_at(n);
        self.0 = b;
        a.to_vec()
    }
    fn words(&mut self, n: usize) -> Vec<F> {
        let b = self.skip(4 * n);
        b.as_chunks()
            .0
            .iter()
            .map(|w| F::new(u32::from_le_bytes(*w)))
            .collect()
    }
    fn nonce(&mut self) {
        self.skip(4);
    }
    fn count(&mut self) -> usize {
        match self.skip(1)[0] as usize {
            a if a < 128 => a,
            a => a - 128 + 128 * self.skip(1)[0] as usize,
        }
    }
    /// The rows and the salts of the opened leaves.
    fn opened(&mut self, width: usize) -> (Vec<F>, Vec<F>) {
        let (mut rows, mut salts) = (vec![], vec![]);
        for _ in 0..self.count() {
            rows.extend(self.words(width));
            salts.extend(self.words(SALT));
        }
        let siblings = self.count();
        self.skip(32 * siblings);
        (rows, salts)
    }
    /// A stage's sumcheck: the sum, then two coefficients and a nonce per variable.
    fn rounds(&mut self, n: usize) -> Vec<F> {
        let mut v = self.words(K);
        for _ in 0..n {
            v.extend(self.words(2 * K));
            self.nonce();
        }
        v
    }
}
fn parse(proof: &[u8]) -> Sent {
    let r = &mut Reader(proof);
    let [s, l] = &STAGES;
    let root0 = r.skip(32);
    let mut outer = r.words(K);
    r.nonce();
    outer.extend(r.words((LOGW + 1) * 5 * K));
    let evaluations = r.words(3 * K);
    r.nonce();
    let rounds0 = r.rounds(s.fold);
    let root1 = r.skip(32);
    r.nonce();
    let answer = r.words(K);
    r.nonce();
    r.nonce();
    let (rows0, salts0) = r.opened(1 << s.fold);
    let rounds1 = r.rounds(l.fold);
    // `masked` follows from the rest.
    r.words(K);
    r.nonce();
    let base = r.words(K * (l.main + l.aux + 2 + l.seed));
    r.nonce();
    let (rows1, salts1) = r.opened(K << l.fold);
    assert!(r.0.is_empty());
    let groups = [
        evaluations,
        outer,
        rounds0,
        rows0,
        answer,
        rounds1,
        rows1,
        base,
        salts0,
        salts1,
    ];
    Sent {
        groups,
        roots: [root0, root1],
    }
}

/// The prover with the same challenges whatever it sends.
fn fixed(w: &Witness, masks: &Masks) -> Sent {
    let mut t = Transcript::new(&[]);
    t.fixed = true;
    protocol::prove(&w.z, w.rows.clone(), &w.publics, masks, &mut t).unwrap();
    parse(&t.proof)
}

fn rank(mut m: Vec<Vec<F>>) -> usize {
    let inverse = |x: F| {
        let bit = |i: u32| (P - 2) >> i & 1 == 1;
        (0..31)
            .rev()
            .fold(F::new(1), |y, i| if bit(i) { y * y * x } else { y * y })
    };
    let mut rank = 0;
    for column in 0..m[0].len() {
        let Some(at) = (rank..m.len()).find(|&r| m[r][column] != F::ZERO) else {
            continue;
        };
        m.swap(rank, at);
        let (top, below) = m.split_at_mut(rank + 1);
        let pivot = &top[rank];
        let inv = inverse(pivot[column]);
        for row in below {
            let c = row[column] * inv;
            row[column..]
                .iter_mut()
                .zip(&pivot[column..])
                .for_each(|(x, &p)| *x -= c * p);
        }
        rank += 1;
    }
    rank
}

/// Replaces family f by fresh draws of it: `draws` of them, or one for each word of
/// group f if that is less. Returns in how many dimensions this moves group f, and the
/// number of draws. The groups before f must not move.
/// `spoil` stands for a mistake in drawing the masks.
fn moves(f: usize, draws: usize, spoil: &(dyn Fn(&mut Masks) + Sync)) -> (usize, usize) {
    let w = sample();
    let draw = |i| {
        let mut m = Masks::draw(&mut rng(100 + i as u32));
        spoil(&mut m);
        m
    };
    let mut base = draw(0);
    let before = fixed(&w, &base);
    let size = before.groups[f].len();
    let draws = draws.min(size);
    let base_family = family(&mut base, f).clone();
    let threads = if draws > 100 { 5 } else { 1 };
    let (w, base, before, base_family) = (&w, &base, &before, &base_family);
    let moved: Vec<Vec<F>> = std::thread::scope(|s| {
        let work = |k| {
            move || {
                let change = |new: &[F]| -> Vec<F> {
                    let mut m = base.clone();
                    family(&mut m, f).copy_from_slice(new);
                    let after = fixed(w, &m);
                    assert!(
                        after.groups[..f] == before.groups[..f],
                        "{} moves a group before it",
                        FAMILIES[f]
                    );
                    let pairs = after.groups[f].iter().zip(&before.groups[f]);
                    pairs.map(|(&a, &b)| a - b).collect()
                };
                let fresh = |i| family(&mut draw(i), f).clone();
                let columns: Vec<_> = (k..draws)
                    .step_by(threads)
                    .map(|i| change(&fresh(i + 1)))
                    .collect();
                if k == 0 && draws > 1 {
                    // Only of an affine map does the rank say anything.
                    let (a, b) = (fresh(1), fresh(1 + threads.min(draws - 1)));
                    let both: Vec<F> = (0..a.len()).map(|i| a[i] + b[i] - base_family[i]).collect();
                    let sum: Vec<F> = change(&a)
                        .iter()
                        .zip(change(&b))
                        .map(|(&x, y)| x + y)
                        .collect();
                    assert!(change(&both) == sum, "{} is not affine", FAMILIES[f]);
                }
                columns
            }
        };
        let running: Vec<_> = (0..threads).map(|k| s.spawn(work(k))).collect();
        running
            .into_iter()
            .flat_map(|t| t.join().unwrap())
            .collect()
    });
    (rank(moved), draws)
}
fn full_rank(f: usize) {
    let (rank, words) = moves(f, usize::MAX, &|_| ());
    println!("{}: rank {rank} for {words} sent words", FAMILIES[f]);
    assert_eq!(rank, words);
}
/// Eight draws must move the group in eight dimensions, or in all it has.
fn hides(f: usize, spoil: &(dyn Fn(&mut Masks) + Sync)) -> bool {
    let (rank, wanted) = moves(f, 8, spoil);
    rank == wanted
}
#[test]
fn small_groups_are_uniform() {
    [0, 1, 2, 4, 5].into_iter().for_each(full_rank);
}
#[test]
fn first_openings_are_uniform() {
    full_rank(3);
}
#[test]
fn second_openings_are_uniform() {
    full_rank(6);
}
#[test]
fn base_case_is_uniform() {
    full_rank(7);
}

/// No two proofs of one statement agree anywhere, and no salt word comes back.
fn fresh(spoil: &dyn Fn(&mut Masks)) -> bool {
    let w = sample();
    let [a, b] = [7, 8].map(|i| {
        let mut m = Masks::draw(&mut rng(i));
        spoil(&mut m);
        fixed(&w, &m)
    });
    let differ =
        |(a, b): (&Vec<F>, &Vec<F>)| a.len() == b.len() && a.iter().zip(b).all(|(a, b)| a != b);
    let salts: Vec<&[F]> = [&a, &b]
        .iter()
        .flat_map(|s| s.groups[8..].iter().flat_map(|g| g.chunks(SALT)))
        .collect();
    let distinct: HashSet<Vec<u8>> = salts.iter().map(|s| bytes(s)).collect();
    a.groups.iter().zip(&b.groups).all(differ)
        && a.roots.iter().zip(&b.roots).all(|(a, b)| a != b)
        && distinct.len() == salts.len()
}

#[test]
fn mask_tests_notice_a_missing_mask() {
    let zero = |i: usize| move |m: &mut Masks| family(m, i).fill(F::ZERO);
    for (f, name) in FAMILIES.into_iter().enumerate().take(8) {
        assert!(hides(f, &|_| ()), "{name}");
        assert!(!hides(f, &zero(f)), "{name} may be zero");
    }
    let one_word = |m: &mut Masks| m.evaluations[7] = F::ZERO;
    assert_eq!(moves(0, usize::MAX, &one_word), (17, 18));
    assert!(fresh(&|_| ()));
    for f in [8, 9] {
        assert!(!fresh(&zero(f)), "{} may be zero", FAMILIES[f]);
        // One salt for all leaves.
        assert!(!fresh(&|m| {
            let s = family(m, f);
            (SALT..s.len()).for_each(|i| s[i] = s[i % SALT]);
        }));
    }
}

#[test]
fn proofs_of_one_statement_share_nothing() {
    let r = &mut rng(5);
    let (path, ctx) = (siblings(r), words(r));
    let proofs = [(); 3].map(|()| prove(&[3; 24], 5, &path, &ctx).unwrap());
    let mut roots = HashSet::new();
    let mut values = HashSet::new();
    let mut total = 0;
    for (publics, proof) in &proofs {
        assert_eq!(*publics, proofs[0].0);
        let sent = parse(proof);
        roots.extend(sent.roots);
        // Sixteen bytes each, so an equal pair is no accident.
        for g in &sent.groups {
            for x in g.as_chunks::<4>().0 {
                values.insert(bytes(x));
                total += 1;
            }
        }
    }
    assert_eq!((roots.len(), values.len()), (6, total));
}

#[test]
fn randomness_is_hedged_and_unbiased() {
    let first = |mut r: Rng| [(); 8].map(|()| r.element());
    let (w, v) = ([F::new(1)], [F::new(2)]);
    let streams = [
        Rng::new(&[0; 32], &w, &[0]),
        Rng::new(&[1; 32], &w, &[0]),
        Rng::new(&[0; 32], &v, &[0]),
        Rng::new(&[0; 32], &w, &[1]),
    ]
    .map(first);
    for i in 0..4 {
        for j in 0..i {
            assert!((0..8).all(|k| streams[i][k] != streams[j][k]));
        }
    }
    // Reducing 31 bits mod p would hit the lowest 2²⁴ values twice as often.
    let (r, n) = (&mut rng(6), 1 << 20);
    let low = (0..n)
        .filter(|_| r.element().as_canonical_u32() < 1 << 24)
        .count() as f64;
    let mean = n as f64 * (1u32 << 24) as f64 / P as f64;
    assert!(
        (low - mean).abs() < 6.0 * mean.sqrt(),
        "{low} instead of {mean}"
    );
}

#[test]
fn speed() {
    let (path, n) = ([[1; 36]; DEPTH], 20);
    let start = std::time::Instant::now();
    let sizes: Vec<usize> = (0..n)
        .map(|i| prove(&[i; 24], 1, &path, &[0; 36]).unwrap().1.len())
        .collect();
    let (low, high) = (sizes.iter().min().unwrap(), sizes.iter().max().unwrap());
    println!(
        "{:?} for a proof of {low} to {high} bytes",
        start.elapsed() / n as u32
    );
}
