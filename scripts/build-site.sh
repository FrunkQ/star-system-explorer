#!/usr/bin/env bash
# Build the deployable static site into dist/ (Cloudflare Workers Builds runs
# this as `npm run build`; `npx wrangler deploy` then serves dist/ per
# wrangler.jsonc). Works on a bare Linux build image: installs Rust (the
# pinned toolchain from rust-toolchain.toml) and the prebuilt wasm-bindgen CLI
# when they are missing. The site is the GM shell (chart room) at /, the
# players page at /players.html, and the cross-device check page at /harness/.
set -euo pipefail
cd "$(dirname "$0")/.."
WB=0.2.130
if ! command -v cargo >/dev/null; then
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain none
  export PATH="$HOME/.cargo/bin:$PATH"
fi
if ! command -v wasm-bindgen >/dev/null || [ "$(wasm-bindgen --version | cut -d' ' -f2)" != "$WB" ]; then
  mkdir -p .tools
  curl -sSfL "https://github.com/rustwasm/wasm-bindgen/releases/download/$WB/wasm-bindgen-$WB-x86_64-unknown-linux-musl.tar.gz" \
    | tar -xz -C .tools
  export PATH="$PWD/.tools/wasm-bindgen-$WB-x86_64-unknown-linux-musl:$PATH"
fi
scripts/build-harness.sh
scripts/build-shell.sh
rm -rf dist
mkdir -p dist/harness
cp -r packages/shell/dist/. dist/
cp -r tests/harness/. dist/harness/
rm -f dist/harness/run-node.mjs dist/harness/run-browsers.mjs dist/harness/bench.mjs
# The check page tests the site's own kernel, the very file players get, not a second copy of it.
cmp dist/kernel/wasm/*.wasm dist/harness/pkg/kernel/sse_wasm_bg.wasm
rm -rf dist/harness/pkg/kernel
sed -i.bak 's#data-kernel="./pkg/kernel/"#data-kernel="../kernel/"#' dist/harness/index.html && rm dist/harness/index.html.bak
grep -q 'data-kernel="../kernel/"' dist/harness/index.html
# The fudge register and the build rulings as one readable page each, from main's row files (scripts/registers.py).
node scripts/build-registers.mjs dist
# BP1: the kernel and its built-in files carry their content hash in their names, so they never change: cache them for
# ever. Their index (builtin/index.json) keeps the host's default, checked on each visit, so pack updates arrive.
cat > dist/_headers <<'HEADERS'
/kernel/wasm/*
  Cache-Control: public, max-age=31536000, immutable
/kernel/builtin/files/*
  Cache-Control: public, max-age=31536000, immutable
HEADERS
# The content security policy and two safety headers for every page and worker (scripts/site-csp.mjs, one source
# shared with scripts/serve.mjs so browser tests run under the same policy).
node scripts/site-csp.mjs >> dist/_headers
# What this build is (channel, commit, release tag): scripts/build-stamp.mjs, the same rule the shell reads.
node scripts/build-stamp.mjs > dist/build.json
cat dist/build.json
# Only a release is for search engines: beta, preview and local builds ask not to be indexed.
if ! grep -q '"channel": "release"' dist/build.json; then
  printf '/*\n  X-Robots-Tag: noindex\n' >> dist/_headers
fi
# The list of the app's files again, now that the site has all of them, and while the kernel is still among them (OF1).
node scripts/build-offline.mjs dist
# The kernel bucket: the kernel and the page's code kept under their hashes before the deploy names them.
node scripts/keep-kernel.mjs dist
echo "site ready in dist/"
