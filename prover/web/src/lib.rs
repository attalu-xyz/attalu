//! `prover` for JavaScript: bytes in and out, bad input is an `Error` and not a trap.
use wasm_bindgen::prelude::*;

fn bytes<'a, const N: usize>(b: &'a [u8], what: &str) -> Result<&'a [u8; N], JsError> {
    b.try_into()
        .map_err(|_| JsError::new(&format!("{what} must be {N} bytes")))
}
fn secret(sk: &[u8]) -> Result<&[u8; 24], JsError> {
    bytes(sk, "secret")
}

#[wasm_bindgen]
pub fn leaf(sk: &[u8]) -> Result<Vec<u8>, JsError> {
    Ok(prover::leaf(secret(sk)?).to_vec())
}
#[wasm_bindgen]
pub fn nullifier(sk: &[u8]) -> Result<Vec<u8>, JsError> {
    Ok(prover::nullifier(secret(sk)?).to_vec())
}
#[wasm_bindgen]
pub fn parent(left: &[u8], right: &[u8]) -> Result<Vec<u8>, JsError> {
    let node = prover::parent(bytes(left, "left")?, bytes(right, "right")?);
    Ok(node.map_err(|e| JsError::new(&e))?.to_vec())
}
/// `siblings` are joined, leaves first. Returns the 116 bytes of publics, then the proof.
/// `index` is a float so that -1 or 2^32 is refused instead of wrapped.
#[wasm_bindgen]
pub fn prove(sk: &[u8], index: f64, siblings: &[u8], ctx: &[u8]) -> Result<Vec<u8>, JsError> {
    if index.fract() != 0.0 || !(0.0..=u32::MAX as f64).contains(&index) {
        return Err(JsError::new("index must be a 32-bit unsigned integer"));
    }
    let (siblings, rest) = siblings.as_chunks::<36>();
    if !rest.is_empty() {
        return Err(JsError::new("siblings must be 36 bytes each"));
    }
    let (publics, proof) = prover::prove(secret(sk)?, index as u32, siblings, bytes(ctx, "ctx")?)
        .map_err(|e| JsError::new(&e))?;
    Ok([&publics[..], &proof].concat())
}
