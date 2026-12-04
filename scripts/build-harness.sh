#!/usr/bin/env bash
# Build the cross-device check site into tests/harness/ (pkg/ is generated):
# hash harness (direct wasm) plus the kernel contract run through a Web Worker.
set -euo pipefail
cd "$(dirname "$0")/.."
# Its own profile (Cargo.toml, profile.wasm-release), then wasm-opt and the size check: Cloudflare refuses any file over 25 MiB.
cargo build -p sse-wasm --profile wasm-release --target wasm32-unknown-unknown
wasm-bindgen --target web --remove-name-section --out-dir tests/harness/pkg target/wasm32-unknown-unknown/wasm-release/sse_wasm.wasm
scripts/wasm-opt.sh tests/harness/pkg/sse_wasm_bg.wasm
scripts/check-kernel-size.sh tests/harness/pkg/sse_wasm_bg.wasm
# BP1: the kernel's built-in packs beside each copy of its glue.
node scripts/build-builtin.mjs tests/harness/pkg
mkdir -p packages/kernel-client/wasm
cp tests/harness/pkg/sse_wasm* packages/kernel-client/wasm/
node scripts/build-builtin.mjs packages/kernel-client/wasm
[ -d node_modules/typescript ] || npm install --no-audit --no-fund
npx tsc -p packages/kernel-client
# VP4: the drawing bench (speed probe and placement, three.js bundled) for the bench on this page.
npx vite build --config packages/renderer/bench.vite.config.ts
rm -rf tests/harness/pkg/client tests/harness/pkg/fixtures
mkdir -p tests/harness/pkg/client tests/harness/pkg/fixtures/packs
cp packages/kernel-client/dist/kernel-client/src/*.js tests/harness/pkg/client/
cp tests/fixtures/packs/*.json tests/harness/pkg/fixtures/packs/
cp tests/contract/requests.json tests/harness/pkg/fixtures/requests.json
cp tests/golden/harness.json tests/harness/pkg/golden.json
cp packages/ui-contract/src/perf-chunks.json tests/harness/pkg/perf-chunks.json
cp tests/golden/contract.jsonl tests/harness/pkg/contract.jsonl
python3 -c 'import json, pathlib; print(json.dumps([{"name": p.stem, "requests": json.loads(p.read_text()), "golden": pathlib.Path(f"tests/golden/areas/{p.stem}.jsonl").read_text().rstrip("\n").split("\n")} for p in sorted(pathlib.Path("tests/contract/areas").glob("*.json"))]))' > tests/harness/pkg/fixtures/areas.json
python3 -c 'import json; print(json.dumps({k: json.load(open(f"tests/golden/{k}.json")) for k in ["resolve", "sift", "observe", "suite", "cosmos", "formation", "formation-early", "formation-accrete", "formation-accrete-dole", "formation-growth", "formation-upheaval", "formation-leftovers", "formation-pipeline", "classify", "life", "place", "time", "time-generated", "surface", "surface-atlas", "surface-plates", "surface-wear", "surface-impacts", "surface-regimes", "surface-cover", "cosmology", "haloes", "galaxy", "galaxy-events", "envelope", "life-budget", "life-history", "life-biosphere", "stars", "life-signatures", "life-feedback", "nav", "nucleus"]}))' > tests/harness/pkg/engines.json
ls tests/fixtures/packs/*.json | xargs -n1 basename | sed 's/\.json$//' | python3 -c 'import sys,json; print(json.dumps([l.strip() for l in sys.stdin]))' > tests/harness/pkg/fixtures/packs.json
echo "site ready in tests/harness/ (serve that folder over http, e.g. npm run harness)"
