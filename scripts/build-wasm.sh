#!/usr/bin/env bash
# Build the kernel to WebAssembly and generate its JS glue for the client.
set -euo pipefail
cd "$(dirname "$0")/.."
# Its own profile (Cargo.toml, profile.wasm-release), then wasm-opt and the size check: over 25 MiB it is served from the bucket.
cargo build -p sse-wasm --profile wasm-release --target wasm32-unknown-unknown
wasm-bindgen --target web --remove-name-section --out-dir packages/kernel-client/wasm target/wasm32-unknown-unknown/wasm-release/sse_wasm.wasm
scripts/wasm-opt.sh packages/kernel-client/wasm/sse_wasm_bg.wasm
scripts/check-kernel-size.sh packages/kernel-client/wasm/sse_wasm_bg.wasm
# BP1: the built-in packs the kernel no longer compiles in, beside its glue.
node scripts/build-builtin.mjs packages/kernel-client/wasm
