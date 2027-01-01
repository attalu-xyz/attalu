# prover

Makes the zero-knowledge proof that pays for a private bet. The proof says:

> I know the secret of a leaf in the tree with this root, and this is the secret's nullifier.

It does not say which leaf. It is bound to a **context**, 36 bytes that the vault derives from the network, its own
address and the receiver, so a copied proof pays nobody else.

The crate proves this one statement and nothing else. [`contracts/verifier`](../contracts/verifier) checks the proof
inside the vault contract, and [`web`](web) packs the crate as WebAssembly for the browser.

> **Research code, not audited.** Nobody has reviewed independently that the proofs hide the secret. See
> [Limits](#limits).

## Use it

```rust
use prover::{DEPTH, Words, leaf, nullifier, parent, prove};

/// The verifier takes SHA-256 from its host: here a crate, in the contract a Soroban function.
struct Host;
impl verifier::Sha for Host {
    fn sha(&self, data: &[u8]) -> [u8; 32] {
        use sha2::Digest;
        sha2::Sha256::digest(data).into()
    }
}

fn main() -> Result<(), String> {
    let sk = [7; 24]; // in real use 24 random bytes, kept by the owner
    let ctx: Words = [0; 36]; // in real use the vault's `context(to)`

    // The path of leaf 0 in a tree that holds only this leaf: every sibling is an empty subtree.
    let (mut root, mut empty): (Words, Words) = (leaf(&sk), [0; 36]);
    let mut siblings = Vec::new();
    for _ in 0..DEPTH {
        siblings.push(empty);
        root = parent(&root, &empty)?;
        empty = parent(&empty, &empty)?;
    }

    let (publics, proof) = prove(&sk, 0, &siblings, &ctx)?;
    assert_eq!(publics[..36], root);
    assert_eq!(publics[36..72], nullifier(&sk));
    assert!(verifier::verify(&Host, &publics, &proof));
    Ok(())
}
```

**`prove` does not know the vault's root.** It computes the root from the leaf and the siblings it is given. With a
wrong index or an outdated sibling it still returns a valid proof, for a root the vault has never had. Compare the first
36 bytes of `publics` with the root you expect before you send them.

### Functions

| Function | Returns |
|---|---|
| `leaf(sk)` | What a deposit puts into the tree |
| `nullifier(sk)` | What the vault records when the note is spent, so that it is spent once |
| `parent(left, right)` | The tree node above two nodes |
| `prove(sk, index, siblings, ctx)` | The public words and the proof, as the vault's `spend` takes them |

Bad input is an `Err` with a message, never a panic:

| Error | Cause |
|---|---|
| `… siblings instead of 32` | `siblings` needs exactly `DEPTH` nodes, the leaf's neighbour first |
| `… has a word that is not below p` | A node or the context is not canonical, see below |
| `no system randomness` | The system or the browser gave no random bytes; there is no weaker fallback |
| `unlucky challenges`, `no grinding nonce`, `grinding failed` | Not expected to happen. Call `prove` again: it draws new randomness |

## Bytes

The field is KoalaBear, p = 2³¹ − 2²⁴ + 1 = 2130706433. A **word** is one field element, 4 bytes little endian. `Words`,
36 bytes, is nine of them: a leaf, a nullifier, a tree node or a context. Each word must be below p, so that a value has
only one encoding.

A secret is 24 bytes, read as six words. Any bytes will do, because each word is reduced mod p.

### Tree

32 levels, so `index` is a `u32`. An empty leaf is 36 zero bytes, and an empty node is the parent of two empty ones. Bit
`l` of `index`, the lowest first, is 1 where the node on level `l` is the right child.

The hash is Poseidon2 over KoalaBear, width 24, x³, 8 full and 23 partial rounds, with constants in
[`params.rs`](../contracts/verifier/src/params.rs):

- `leaf` and `nullifier` hash the same secret under different tags.
- `parent` permutes `left ‖ right ‖ 0…` and returns the sum of `left`, `right`, and words 0–8 and 9–17 of the result.

### Public words

| Bytes | Content |
|---|---|
| 0–35 | Root |
| 36–71 | Nullifier |
| 72–75 | Campaign, always 1 |
| 76–79 | Side, always 0 |
| 80–115 | Context |

Campaign and side are left from an earlier form of the circuit. The vault refuses any other value.

### Proof

In this order. An element is one of the extension field, six words or 24 bytes; a nonce is 4 bytes.

| Part | Content | Bytes |
|---|---|---|
| First commitment | Merkle root over the witness and its masks | 32 |
| Outer sumcheck | Sum, nonce, 15 × 5 coefficients, 3 evaluations, nonce | 1,904 |
| First fold | Sum, 5 × (2 coefficients, nonce) | 284 |
| Second commitment | Merkle root over the folded witness | 32 |
| Switch | Nonce, out-of-domain answer, 2 nonces | 36 |
| Openings of the first | At most 48 leaves of 148 bytes, then the siblings that the verifier cannot compute | varies |
| Second fold | Sum, 2 × (2 coefficients, nonce) | 128 |
| Base case | Masked claim, nonce, 203 elements, nonce | 4,904 |
| Openings of the second | At most 53 leaves of 116 bytes, then siblings | varies |

Each list of leaves or siblings starts with its length, in one or two bytes (LEB128). The size varies, because queries
can hit the same leaf and paths share nodes: the proofs measured took 40,366 to 42,146 bytes.

## How a proof is made

1. **Witness** (`circuit`): the secret, the siblings, the bits of the index, and every intermediate value of 34 hashes.
   That is 14,958 constraints of the form a·b = c.
2. **Masks** (`masks`): all randomness, drawn before anything else from SHA-256 over 32 fresh system bytes, the public
   words and the witness. Should the system's bytes be bad, the masks still depend on the secret.
3. **Proof** (`protocol`): commits to the masked witness, reduces all constraints to one linear claim with a sumcheck,
   folds the witness from 32 rows to one and that again from 4 rows to one, and sends the result under a last mask.
   Every challenge is a SHA-256 hash of what was sent before it (`transcript`).

The argument why the sent values hide the secret, and what it leaves open, is at the top of
[`protocol.rs`](src/protocol.rs).

| Module | What it holds |
|---|---|
| [`lib.rs`](src/lib.rs) | The public functions and the input checks |
| [`circuit.rs`](src/circuit.rs) | The constraints and the values that satisfy them |
| [`masks.rs`](src/masks.rs) | The random generator and every mask |
| [`protocol.rs`](src/protocol.rs) | The proof, in the order in which the verifier reads it |
| [`commit.rs`](src/commit.rs) | Reed–Solomon encoding and the salted Merkle tree |
| [`transcript.rs`](src/transcript.rs) | Challenges, grinding and the proof's bytes |
| [`field.rs`](src/field.rs) | Plonky3's KoalaBear, and our extension F[X]/(X⁶ + X³ + 1) |

The design and its parameters follow the circuits of Logos Blockchain; the code is ours. See the
[credits](../README.md#credits-and-licence).

## In the browser

`web/` wraps the four functions for JavaScript. `prove` there takes the 32 siblings joined and returns the 116 public
bytes followed by the proof; bad input throws an `Error`. The app calls it through a worker,
[`client.ts`](../web/src/vault/prover/client.ts).

The built package is committed, so the app builds without Rust. **After any change to this crate, rebuild it:**

```sh
prover/web/build.sh    # needs wasm-bindgen of the version in web/Cargo.toml; wasm-opt is optional
```

In Chromium on the development machine one proof took about 0.12 s in the worker and 6.6 MiB of memory (1 January 2027).
Phones were not measured.

## Test

From the repo's root:

```sh
cargo test --release --manifest-path prover/Cargo.toml    # without --release it is slow
cd web && npx playwright test prover                      # the package in a real Chromium
```

The tests check that the contract's verifier accepts the proofs and refuses them once a public word changes, that every
variable of the circuit is constrained, that the field agrees with the verifier's, and that each group of sent values is
uniform when its masks are, and not when a mask is missing.

## Change it

- **The circuit, the parameters and the order of the proof exist twice**, here and in `contracts/verifier`. Change both
  together. The vault contract cannot be upgraded, so a new verifier means a new vault, and the notes of the old one
  stay there.
- New randomness belongs in `Masks`, and the argument in `protocol.rs` and its tests have to cover it.

## Limits

- **Not audited.** The step from "every sent value is uniform" to zero knowledge of the whole protocol is argued, not
  proved.
- **No security level is claimed.**
- **Time can leak.** Plonky3 reduces some words with `%`, also secret ones, and nothing promises constant time in a
  browser.
- **Secrets are not wiped from memory.**
