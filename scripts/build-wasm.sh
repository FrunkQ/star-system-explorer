#!/usr/bin/env bash
# Build the kernel to WebAssembly and generate its JS glue for the client.
set -euo pipefail
cd "$(dirname "$0")/.."
# Size-optimised profile (Cargo.toml, profile.wasm-release): Cloudflare refuses any file over 25 MiB.
cargo build -p sse-wasm --profile wasm-release --target wasm32-unknown-unknown
wasm-bindgen --target web --remove-name-section --out-dir packages/kernel-client/wasm target/wasm32-unknown-unknown/wasm-release/sse_wasm.wasm
