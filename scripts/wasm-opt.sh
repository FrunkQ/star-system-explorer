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
# Binaryen's own build for this machine (it publishes Linux, macOS and Windows; 2 Dec a Windows PC got the Linux one and
# failed with "Exec format error"). Each platform keeps its own folder, so a stale download from another one is never run.
case "$(uname -s)-$(uname -m)" in
  Linux-x86_64) plat=x86_64-linux ;;
  Linux-aarch64 | Linux-arm64) plat=aarch64-linux ;;
  Darwin-x86_64) plat=x86_64-macos ;;
  Darwin-arm64) plat=arm64-macos ;;
  MINGW*-x86_64 | MSYS*-x86_64 | CYGWIN*-x86_64) plat=x86_64-windows ;;
  *) plat="" ;;
esac
exe=""
[ "$plat" = x86_64-windows ] && exe=.exe
# Without a wasm-opt the kernel is about 1.4 MB larger but works the same, so a local build carries on and says so;
# CI (CI=true) must not, because the size check and the deploy assume the optimised kernel.
skip() {
  if [ "${CI:-}" = true ]; then
    echo "::error::wasm-opt: $1"
    exit 1
  fi
  echo "wasm-opt: SKIPPED, $1. The kernel is left unoptimised (about 1.4 MB larger; fine locally, never deploy it)."
  exit 0
}
if [ -n "${WASM_OPT:-}" ]; then
  WO="$WASM_OPT" # a wasm-opt of your own (e.g. from a package manager); version $BV is the one CI uses
else
  [ -n "$plat" ] || skip "no Binaryen build for $(uname -s) $(uname -m); set WASM_OPT to a wasm-opt of your own"
  dir=".tools/binaryen-version_$BV-$plat"
  WO="$dir/bin/wasm-opt$exe"
  if [ ! -x "$WO" ]; then
    mkdir -p "$dir"
    curl -sSfL "https://github.com/WebAssembly/binaryen/releases/download/version_$BV/binaryen-version_$BV-$plat.tar.gz" \
      | tar -xz --strip-components=1 -C "$dir" || skip "could not fetch Binaryen version_$BV for $plat"
  fi
fi
"$WO" --version >/dev/null 2>&1 || skip "$WO does not run on this machine"
before=$(wc -c <"$1" | tr -d ' ')
# The features rustc's wasm32-unknown-unknown target emits by default (wasm-bindgen keeps them; the name section is gone).
"$WO" -O3 --enable-bulk-memory --enable-nontrapping-float-to-int --enable-sign-ext --enable-mutable-globals \
  --enable-multivalue --enable-reference-types "$1" -o "$1.opt"
mv "$1.opt" "$1"
echo "wasm-opt: $1 $before -> $(wc -c <"$1" | tr -d ' ') bytes"
