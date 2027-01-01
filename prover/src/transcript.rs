//! The prover's side of the verifier's Fiat–Shamir transcript, and the proof's bytes.
use crate::field::{E, F, P, bytes};
use p3_field::PrimeField32;
use sha2::{Digest, Sha256};
use verifier::params::STATE0;

pub fn sha(data: &[u8]) -> [u8; 32] {
    Sha256::digest(data).into()
}
/// Word i of a digest as a candidate field element: 31 bits, to be refused above p.
pub fn candidate(digest: &[u8; 32], i: usize) -> Option<F> {
    let x = u32::from_le_bytes(digest.as_chunks::<4>().0[i]) & 0x7fff_ffff;
    (x < P).then(|| F::new(x))
}
fn squeeze(state: &[u8], ctr: u32) -> [u8; 32] {
    let mut b = [1; 37];
    b[1..33].copy_from_slice(state);
    b[33..].copy_from_slice(&ctr.to_le_bytes());
    sha(&b)
}

pub struct Transcript {
    /// 0 ‖ state ‖ what is queued.
    buf: Vec<u8>,
    out: [u8; 32],
    at: usize,
    ctr: u32,
    pub proof: Vec<u8>,
    /// Challenges that ignore what was sent, so that the mask tests see the prover as
    /// a function of its masks alone.
    #[cfg(test)]
    pub fixed: bool,
}
impl Transcript {
    pub fn new(publics: &[u8]) -> Self {
        Transcript {
            buf: [&[0], &STATE0[..], publics].concat(),
            out: [0; 32],
            at: 8,
            ctr: 0,
            proof: Vec::with_capacity(1 << 16),
            #[cfg(test)]
            fixed: false,
        }
    }
    pub fn send_bytes(&mut self, b: &[u8]) {
        self.buf.extend_from_slice(b);
        self.proof.extend_from_slice(b);
    }
    pub fn send(&mut self, e: E) {
        for x in e.0 {
            self.send_bytes(&bytes(x));
        }
    }
    fn base(&mut self) -> F {
        if self.buf.len() > 33 {
            #[cfg(test)]
            if self.fixed {
                self.buf.truncate(33);
            }
            let state = sha(&self.buf);
            self.buf.truncate(1);
            self.buf.extend_from_slice(&state);
            (self.at, self.ctr) = (8, 0);
        }
        loop {
            if self.at == 8 {
                self.out = squeeze(&self.buf[1..], self.ctr);
                self.ctr += 1;
                self.at = 0;
            }
            self.at += 1;
            if let Some(x) = candidate(&self.out, self.at - 1) {
                return x;
            }
        }
    }
    pub fn challenge(&mut self) -> E {
        E(std::array::from_fn(|_| self.base()))
    }
    pub fn index(&mut self, bits: usize) -> usize {
        self.base().as_canonical_u32() as usize & ((1 << bits) - 1)
    }
    /// Sends the least nonce after which `index(bits)` is 0. It is a function of what
    /// was already sent, so neither it nor the time to find it tells anything new.
    pub fn grind(&mut self, bits: usize) -> Result<(), String> {
        if bits == 0 {
            self.proof.extend_from_slice(&[0; 4]);
            return Ok(());
        }
        #[cfg(test)]
        if self.fixed {
            self.send_bytes(&[0; 4]);
            self.index(bits);
            return Ok(());
        }
        let prefix = Sha256::new_with_prefix(&self.buf);
        let good = |nonce: &u32| {
            let state = prefix.clone().chain_update(nonce.to_le_bytes()).finalize();
            // A nonce whose first word is refused is passed over; the verifier would
            // look at the second.
            candidate(&squeeze(&state, 0), 0)
                .is_some_and(|x| x.as_canonical_u32().trailing_zeros() as usize >= bits)
        };
        let nonce = (0..P).find(good).ok_or("no grinding nonce")?;
        self.send_bytes(&nonce.to_le_bytes());
        match self.index(bits) {
            0 => Ok(()),
            _ => Err("grinding failed".into()),
        }
    }
}
