#!/usr/bin/env bash
# Builds web/public/pokka/. Needs: rustup target add wasm32-unknown-unknown; cargo install wasm-bindgen-cli --version 0.2.129
set -euo pipefail
cd "$(dirname "$0")"
# Panic messages would otherwise carry this computer's folder names into the published file.
native() { command -v cygpath >/dev/null && cygpath -w "$1" || echo "$1"; }
export CARGO_ENCODED_RUSTFLAGS
CARGO_ENCODED_RUSTFLAGS=$(printf '%s\x1f' -Ctarget-feature=+simd128 \
  "--remap-path-prefix=$(native "$PWD")=/src" "--remap-path-prefix=$(native "${RUSTUP_HOME:-$HOME/.rustup}")=/rustup" \
  "--remap-path-prefix=$(native "${CARGO_HOME:-$HOME/.cargo}")=/cargo")
CARGO_ENCODED_RUSTFLAGS=${CARGO_ENCODED_RUSTFLAGS%$'\x1f'}
cargo build --release --target wasm32-unknown-unknown
"${WASM_BINDGEN:-wasm-bindgen}" target/wasm32-unknown-unknown/release/pokka_browser.wasm --target web --no-typescript --out-dir ../web/public/pokka
