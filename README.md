# Stellar prediction market

Working notes; the full README comes with the first release.

- `contracts/market`: markets and order book; an admin resolves for now (Soroban)
- `contracts/vault`: the private vault, funds a bet without showing who pays
- `contracts/verifier`: checks the vault's zero-knowledge proof on chain
- `prover`: makes that proof, to run in the browser later
- `web`: the app
- `sim`: attack simulation of a parked design, disputes by staking

Build and test (the first test run compiles for about two minutes):

```
stellar contract build --package market --optimize=false
stellar contract build --package vault --optimize=false
cargo test                                            # all contracts
cargo test -- --ignored --nocapture                   # what the wasm costs on the network
cargo test --manifest-path prover/Cargo.toml -p prover
```

Nothing here has been audited.
