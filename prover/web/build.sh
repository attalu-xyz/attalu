#!/usr/bin/env bash
# Builds web/src/vault/prover/pkg, which is committed so that the web app builds without Rust.
# WASM_BINDGEN and WASM_OPT point at the tools if they are not on PATH.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../.." && pwd)
out=$repo/web/src/vault/prover/pkg

version=$(sed -n 's/^wasm-bindgen = "=\(.*\)"$/\1/p' "$here/Cargo.toml")
bindgen=${WASM_BINDGEN:-wasm-bindgen}
if [ "$("$bindgen" --version 2>/dev/null || true)" != "wasm-bindgen $version" ]; then
  echo "build.sh needs wasm-bindgen $version. Install it with:" >&2
  echo "  cargo install wasm-bindgen-cli --version $version" >&2
  echo "or set WASM_BINDGEN to its path." >&2
  exit 1
fi

# "s": 30% smaller than 3 and about as fast to prove; "z" proves half as fast.
export CARGO_PROFILE_RELEASE_OPT_LEVEL=${OPT_LEVEL:-s}
export CARGO_PROFILE_RELEASE_LTO=true CARGO_PROFILE_RELEASE_CODEGEN_UNITS=1
export CARGO_PROFILE_RELEASE_PANIC=abort CARGO_PROFILE_RELEASE_STRIP=debuginfo
# No paths of the build machine in a committed binary.
# The last match wins, so the home directory, the catch-all, goes first.
export RUSTFLAGS="--remap-path-prefix=$HOME=home --remap-path-prefix=$(rustc --print sysroot)=rust --remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=cargo --remap-path-prefix=$repo=."
target=${CARGO_TARGET_DIR:-$repo/prover/target}
cargo build --locked --release --target wasm32-unknown-unknown --target-dir "$target" \
  --manifest-path "$here/Cargo.toml"

rm -rf "$out"
"$bindgen" --target web --remove-name-section --remove-producers-section --out-dir "$out" --out-name prover \
  "$target/wasm32-unknown-unknown/release/prover_web.wasm"

wasm_opt=${WASM_OPT:-$(command -v wasm-opt || true)}
if [ -n "$wasm_opt" ]; then
  "$wasm_opt" -O3 --strip-debug --strip-producers --enable-bulk-memory --enable-mutable-globals \
    --enable-nontrapping-float-to-int --enable-sign-ext --enable-reference-types --enable-multivalue \
    "$out/prover_bg.wasm" -o "$out/prover_bg.wasm"
else
  echo "wasm-opt not found: skipped (the package is larger)" >&2
fi
ls -l "$out/prover_bg.wasm"
