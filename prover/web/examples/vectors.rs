//! Prints the test vectors of `tree.ts`, hashed as the vault contract does it.
type W = [u8; 36];
fn hex(w: &W) -> String {
    format!("\"{}\"", w.iter().map(|b| format!("{b:02x}")).collect::<String>())
}
fn list(w: &[W]) -> String {
    format!("[{}]", w.iter().map(hex).collect::<Vec<_>>().join(","))
}
/// Root and siblings of leaf `index`, level by level over the whole tree.
fn path(leaves: &[W], mut index: usize) -> (W, Vec<W>) {
    let (mut row, mut empty, mut siblings) = (leaves.to_vec(), [0; 36], Vec::new());
    for _ in 0..prover::DEPTH {
        row.resize(row.len().max(1).next_multiple_of(2), empty);
        siblings.push(*row.get(index ^ 1).unwrap_or(&empty));
        row = row.chunks(2).map(|p| verifier::parent(&p[0], &p[1])).collect();
        empty = verifier::parent(&empty, &empty);
        index /= 2;
    }
    (row[0], siblings)
}
fn main() {
    let leaves: Vec<W> = (0..35).map(|i| prover::leaf(&[i; 24])).collect();
    let cases = [
        (0, 0),
        (1, 0),
        (2, 0),
        (2, 1),
        (3, 2),
        (35, 0),
        (35, 17),
        (35, 34),
    ]
    .map(|(n, i)| {
        let (root, siblings) = path(&leaves[..n], i);
        let siblings = if n == 0 { Vec::new() } else { siblings };
        format!(
            "{{\"count\":{n},\"index\":{i},\"root\":{},\"siblings\":{}}}",
            hex(&root),
            list(&siblings)
        )
    });
    println!("{{\"leaves\":{},\"cases\":[{}]}}", list(&leaves), cases.join(","));
}
