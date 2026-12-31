//! `verify <file>`: the file is 116 bytes of publics, then the proof. Exit code 0 only if the
//! contract's verifier accepts it, and rejects it once a public word changes.
struct Host;
impl verifier::Sha for Host {
    fn sha(&self, d: &[u8]) -> [u8; 32] {
        use sha2::Digest;
        sha2::Sha256::digest(d).into()
    }
}
fn main() {
    let file = std::env::args().nth(1).expect("usage: verify <file>");
    let data = std::fs::read(file).unwrap();
    let (publics, proof) = data.split_at(116);
    assert!(
        verifier::verify(&Host, publics, proof),
        "the verifier refused the proof"
    );
    let mut other = publics.to_vec();
    other[80] ^= 1;
    assert!(
        !verifier::verify(&Host, &other, proof),
        "the proof passed for another context"
    );
    println!("accepted, proof of {} bytes", proof.len());
}
