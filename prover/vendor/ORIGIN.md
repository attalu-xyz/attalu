# Origin of these crates

The eight `pq-*` crates here are not our work. They are copied from `circuit-pq` of Logos Blockchain, written
by thomaslavaur and David Rusu, with a small part by us:
https://github.com/logos-blockchain/research/pull/31 (workspace version 0.1.0, copied on 2026-12-31).

Copyright (c) 2026 Logos Blockchain, under the MIT licence in [LICENSE](LICENSE). The licence of the rest of this
repository does not apply to them. They are a research prototype and nobody has audited them.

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
