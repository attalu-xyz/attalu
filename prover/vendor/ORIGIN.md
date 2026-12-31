# Origin of these crates

The eight `pq-*` crates here are copied from our own earlier research workspace "PQ
Logos circuits" (workspace version 0.1.0, copied on 2026-12-31), licence MIT OR
Apache-2.0 as its manifest says. It is a research prototype and nobody has audited it.

Changed in the copy:

- `tests/`, `src/bin/`, the dev-dependencies and the crates `bench`, `security` and
  `prover-a2` are left out;
- the features `test-config`, `log`, `program`, `profile`, `costs` and `trace` are gone
  from the manifests, so the code behind them is dead, and `prover-c`'s `cheat.rs` and
  `simulator.rs` are deleted;
- `proof_hash::sha` always uses the `sha2` crate; on wasm32 it called a host function of our measurements;
- `parallel` (threads) is no longer a default feature, for browsers.

No other source line differs. Plonky3 (MIT OR Apache-2.0) is not copied: Cargo fetches
the pinned revision.
