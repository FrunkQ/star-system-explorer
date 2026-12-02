#!/usr/bin/env bash
# Shrink a wasm-bindgen output in place with Binaryen's wasm-opt (pinned below; fetched into .tools/ when missing,
# as build-site.sh fetches wasm-bindgen). Cloudflare serves no single file over 25 MiB, and the kernel sat at 24.4
# MiB before this pass. -O3 keeps speed (measured 2 Dec: 1.4 MB smaller, Node harness no slower; -Os saves no
# more), and wasm-opt never reassociates or fuses floating-point maths without --fast-math, so results stay
# bit-identical: the harness and engine goldens check that on every run.
# Usage: scripts/wasm-opt.sh path/to/x_bg.wasm
set -euo pipefail
cd "$(dirname "$0")/.."
BV=123
WO="$PWD/.tools/binaryen-version_$BV/bin/wasm-opt"
if [ ! -x "$WO" ]; then
  mkdir -p .tools
  curl -sSfL "https://github.com/WebAssembly/binaryen/releases/download/version_$BV/binaryen-version_$BV-x86_64-linux.tar.gz" \
    | tar -xz -C .tools
fi
before=$(stat -c %s "$1")
# The features rustc's wasm32-unknown-unknown target emits by default (wasm-bindgen keeps them; the name section is gone).
"$WO" -O3 --enable-bulk-memory --enable-nontrapping-float-to-int --enable-sign-ext --enable-mutable-globals \
  --enable-multivalue --enable-reference-types "$1" -o "$1.opt"
mv "$1.opt" "$1"
echo "wasm-opt: $1 $before -> $(stat -c %s "$1") bytes"
