#!/usr/bin/env bash
# Build the GM shell into packages/shell/dist (static files; any host).
# The kernel runs in a Web Worker from dist/kernel/: the same worker and wasm
# the cross-device harness uses.
set -euo pipefail
cd "$(dirname "$0")/.."
# The kernel is rebuilt when it is missing or older than anything it is built from: the Rust sources, the Cargo files,
# the built-in file list, the tables kept beside them (.json: pack-contents.json), and the packs a crate compiles in. A shell built on an old kernel failed in ways that looked
# like real faults (7 Dec 2026: the Traveller pack refused with "missing field `pack`"). CI's test jobs are handed the
# kernel their run built from the same commit, and say so with --prebuilt: nothing is compared or rebuilt.
wasm=packages/kernel-client/wasm/sse_wasm_bg.wasm
if [ "${1:-}" = --prebuilt ]; then
  [ -f "$wasm" ] || { echo "::error::--prebuilt, but $wasm is missing"; exit 1; }
elif [ ! -f "$wasm" ]; then
  scripts/build-wasm.sh
else
  newer=$(
    {
      find crates Cargo.toml Cargo.lock -newer "$wasm" \( -name '*.rs' -o -name 'Cargo.toml' -o -name 'Cargo.lock' -o -name '*.txt' -o -name '*.json' \) -print || true
      { grep -rhoE 'include_(str|bytes)!\("[^"]*packs/[^"]*"\)' crates || true; } | sed -E 's#^[^"]*"(\.\./)*##; s#"\)$##' | sort -u |
        while read -r p; do if [ -f "$p" ] && [ "$p" -nt "$wasm" ]; then echo "$p"; fi; done
    } | sed -n 1p
  )
  if [ -n "$newer" ]; then
    echo "the kernel wasm is older than $newer: rebuilding it"
    scripts/build-wasm.sh
  fi
fi
[ -d node_modules/svelte ] || npm install --no-audit --no-fund
npx tsc -p packages/kernel-client
rm -rf packages/shell/public/kernel
mkdir -p packages/shell/public/kernel
cp packages/kernel-client/dist/kernel-client/src/*.js packages/shell/public/kernel/
cp packages/kernel-client/wasm/sse_wasm.js packages/kernel-client/wasm/sse_wasm_bg.wasm packages/shell/public/kernel/
# BP1: the kernel's built-in packs, written fresh from the repo (never a stale copy beside an old kernel).
node scripts/build-builtin.mjs packages/shell/public/kernel
# The kernel named by its hash, so browsers keep it and a page never mixes two builds.
node scripts/hash-kernel.mjs packages/shell/public/kernel
rm -rf packages/shell/public/packs && mkdir -p packages/shell/public/packs
cp packs/base-physics/pack.json packages/shell/public/packs/base-physics.json
cp packs/base-time/pack.json packages/shell/public/packs/base-time.json
cp packs/base-light/pack.json packages/shell/public/packs/base-light.json
cp packs/base-sol/pack.json packages/shell/public/packs/base-sol.json
# Measured double stars for the start sheet (Alpha Centauri, Kepler-16), in base-sol's sheet shape (BC1).
cp packs/base-starters/pack.json packages/shell/public/packs/base-starters.json
cp packs/base-reference/pack.json packages/shell/public/packs/base-reference.json
# The base names pack, offered on the Names page while no pack on the stack carries names (NM6).
cp packs/base-names/pack.json packages/shell/public/packs/base-names.json
# The class atlases the Classes page shows while no pack on the stack carries classes (the class gallery).
cp packs/base-atlas/pack.json packages/shell/public/packs/base-atlas.json
# The liquid-water zone's fits, offered to star_zones while no pack on the stack gives them (system edit, WH8).
cp packs/base-climate/pack.json packages/shell/public/packs/base-climate.json
cp packs/base-formation/pack.json packages/shell/public/packs/base-formation.json
cp packs/sse3-classic/pack.json packages/shell/public/packs/sse3-classic.json
cp packs/base-ships/pack.json packages/shell/public/packs/base-ships.json
cp packs/base-parts/pack.json packages/shell/public/packs/base-parts.json
# The future tech ladder: the station builder reads the comfortable spin and the strength for weight from it.
cp packs/base-tech/pack.json packages/shell/public/packs/base-tech.json
# The manifest and crew kinds (track MC): everything aboard a ship, on the base stack so any setting has it.
cp packs/base-manifest/pack.json packages/shell/public/packs/base-manifest.json
# How a landing is filmed (TV23): the rules that pick the shots, a flow anyone may change.
cp packs/base-film/pack.json packages/shell/public/packs/base-film.json
# The holding cards a held screen shows (PB5), read by the share; not on the stack, so no state hash changes.
cp packs/base-presentation/pack.json packages/shell/public/packs/base-presentation.json
# The base postcard set (PC6): one recorded world per card, kept beside the pack.
cp packs/base-presentation/postcards.json packages/shell/public/packs/base-postcards.json
# The class gallery's pre-drawn globes (V14i part 2), fetched when the Classes page first shows a page.
cp packs/base-presentation/class-pictures.json packages/shell/public/packs/base-class-pictures.json
cp packages/shell/src/documents/kestrel.player-data.pack.json packages/shell/public/packs/kestrel-player-data.json
mkdir -p packages/shell/public/packs/samples
cp packages/shell/src/documents/sample.warm-worlds.pack.json packages/shell/public/packs/samples/warm-worlds.json
# The game pack the sector map and world codes screens read (X3).
cp packs/traveller/pack.json packages/shell/public/packs/samples/traveller.json
cp packs/near-future/pack.json packages/shell/public/packs/samples/near-future.json
cp packs/space-opera/pack.json packages/shell/public/packs/samples/space-opera.json
cp packs/base-hooks/pack.json packages/shell/public/packs/samples/base-hooks.json
cp packs/intrigue/pack.json packages/shell/public/packs/samples/intrigue.json
cp packs/world-hooks/pack.json packages/shell/public/packs/samples/world-hooks.json
cp packs/base-resources/pack.json packages/shell/public/packs/samples/base-resources.json
# Ships that fly themselves (ships-by-role RO2): the route program; a GM or a world pack adds it.
cp packs/base-ship-roles/pack.json packages/shell/public/packs/samples/base-ship-roles.json
rm -rf packages/shell/public/samples && mkdir -p packages/shell/public/samples
# The sample save the Make a system dialog offers: the importer fixture with names that say "(sample)", so nobody takes it for the real Sol (Alex, 21 Nov).
cp packages/shell/src/documents/sample-sol.v3.json packages/shell/public/samples/synthetic-sol.json
rm -rf packages/shell/public/scenes
# What makes it installable: the web app manifest and its icons (OF1). app/sw.js is written in at the end.
rm -rf packages/shell/public/app && mkdir -p packages/shell/public/app
cp packages/shell/app/*.png packages/shell/public/app/
cp packages/shell/app/manifest.webmanifest packages/shell/public/
# Documents the screens composer edits and previews (U5).
rm -rf packages/shell/public/documents && mkdir -p packages/shell/public/documents
cp packages/shell/src/documents/players.screen.json packages/shell/src/documents/players.survey.screen.json packages/shell/src/documents/players.bridge-3d.screen.json packages/shell/src/documents/players.land.screen.json packages/shell/src/documents/players.orbit.screen.json packages/shell/src/documents/players.ship.screen.json packages/shell/src/documents/vocab.plain.json packages/shell/src/documents/orac.screen-request.json packages/shell/src/documents/reference-objects.json packages/shell/public/documents/
# The acknowledgements page's list, gathered from the packs, NOTICE and the reference check at every build.
node scripts/build-acknowledgements.mjs packages/shell/public/acknowledgements.json
# SSE_SOURCEMAP: only for recording which source files each browser test uses (tests/ui/used.mjs); never deployed.
npx vite build --config packages/shell/vite.config.ts --logLevel warn ${SSE_SOURCEMAP:+--sourcemap}
# The list of the app's files and the worker that can keep them on a device (OF1).
node scripts/build-offline.mjs packages/shell/dist
echo "shell ready in packages/shell/dist/ (serve it over http, e.g. npm run shell)"
