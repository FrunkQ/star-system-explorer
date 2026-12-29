#!/usr/bin/env bash
# Build the cross-device check site into tests/harness/ (pkg/ is generated): the hash harness and the engine golden
# scenarios (their own wasm, crates/sse-harness-wasm) plus the kernel contract, run through a Web Worker on the very
# kernel players get (pkg/kernel/, a copy of packages/kernel-client/wasm). Usage: scripts/build-harness.sh [--wasm-only | --prebuilt]
#   --wasm-only: build the two wasm files and stop (CI's kernel job, which hands them to every test job)
#   --prebuilt:  build no wasm; both must be there already (CI's test jobs)
set -euo pipefail
cd "$(dirname "$0")/.."
kernel=packages/kernel-client/wasm
check=target/harness-wasm # not under tests/harness: the site copies that folder whole
mode="${1:-}"
if [ "$mode" = --prebuilt ]; then
  for f in "$kernel/sse_wasm_bg.wasm" "$kernel/builtin/index.json" "$check/sse_harness_wasm_bg.wasm"; do
    [ -f "$f" ] || { echo "::error::--prebuilt, but $f is missing"; exit 1; }
  done
else
  scripts/build-wasm.sh
  # The same profile as the kernel (Cargo.toml, profile.wasm-release), wasm-opt and size check: this file is served too.
  # Its own cargo command, so nothing it asks of a shared crate can change the players' kernel.
  cargo build -p sse-harness-wasm --profile wasm-release --target wasm32-unknown-unknown
  wasm-bindgen --target web --remove-name-section --out-dir "$check" target/wasm32-unknown-unknown/wasm-release/sse_harness_wasm.wasm
  scripts/wasm-opt.sh "$check/sse_harness_wasm_bg.wasm"
  scripts/check-kernel-size.sh "$check/sse_harness_wasm_bg.wasm" "device check"
  if [ "$mode" = --wasm-only ]; then exit 0; fi
fi
[ -d node_modules/typescript ] || npm install --no-audit --no-fund
npx tsc -p packages/kernel-client
rm -rf tests/harness/pkg
mkdir -p tests/harness/pkg/kernel tests/harness/pkg/client tests/harness/pkg/fixtures/packs
cp "$check"/sse_harness_wasm* tests/harness/pkg/
cp "$kernel/sse_wasm.js" "$kernel/sse_wasm_bg.wasm" tests/harness/pkg/kernel/
# BP1: the kernel's built-in packs beside its glue; the scenarios read the same ones.
node scripts/build-builtin.mjs tests/harness/pkg/kernel
# VP4: the drawing bench (speed probe and placement, three.js bundled) for the bench on this page.
npx vite build --config packages/renderer/bench.vite.config.ts
cp packages/kernel-client/dist/kernel-client/src/*.js tests/harness/pkg/client/
cp tests/fixtures/packs/*.json tests/harness/pkg/fixtures/packs/
cp tests/contract/requests.json tests/harness/pkg/fixtures/requests.json
cp tests/golden/harness.json tests/harness/pkg/golden.json
cp packages/ui-contract/src/perf-chunks.json tests/harness/pkg/perf-chunks.json
cp tests/golden/contract.jsonl tests/harness/pkg/contract.jsonl
python3 -c 'import json, pathlib; print(json.dumps([{"name": p.stem, "requests": json.loads(p.read_text()), "golden": pathlib.Path(f"tests/golden/areas/{p.stem}.jsonl").read_text().rstrip("\n").split("\n")} for p in sorted(pathlib.Path("tests/contract/areas").glob("*.json"))]))' > tests/harness/pkg/fixtures/areas.json
# Every engine golden (each file in tests/golden/ but the hash harness's); sse-harness-wasm's tests hold its scenario list to the same files.
python3 -c 'import json, pathlib; print(json.dumps({p.stem: json.loads(p.read_text()) for p in sorted(pathlib.Path("tests/golden").glob("*.json")) if p.stem != "harness"}))' > tests/harness/pkg/engines.json
# Files the engine scenarios read that are not built in (sse-harness-wasm ENGINE_INPUTS).
for p in packs/traveller/pack.json tests/fixtures/weather/aerosols.json; do mkdir -p "tests/harness/pkg/inputs/$(dirname "$p")"; cp "$p" "tests/harness/pkg/inputs/$p"; done
ls tests/fixtures/packs/*.json | xargs -n1 basename | sed 's/\.json$//' | python3 -c 'import sys,json; print(json.dumps([l.strip() for l in sys.stdin]))' > tests/harness/pkg/fixtures/packs.json
echo "site ready in tests/harness/ (serve that folder over http, e.g. npm run harness)"
