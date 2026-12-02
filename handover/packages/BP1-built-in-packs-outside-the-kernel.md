# BP1: built-in packs outside the kernel, versioned and loaded automatically

Status: **scoped, not built**. Alex is to see this plan before anyone starts (2 Dec 2026). Written by the thread
"Fix the failing Cloudflare deploy" alongside the kernel optimiser and size check.

## Why

Cloudflare serves no single file over 25 MiB. The kernel (`sse_wasm_bg.wasm`) passed that on 27 Nov and the site
stopped deploying until 2 Dec. After a full-speed build, the name section removed and wasm-opt, it is 23.1 MiB
(24.2 MB). The size check warns from 23 MiB and fails above 25 MiB, so roughly 2 MB is left, and several kernel
packages land each day.

What fills the kernel (measured 2 Dec on the opt-level 2 build, 25.6 MB before wasm-opt):

| Part | Size | Note |
|---|---|---|
| Code | 19.9 MB | 8.4 MB of it is serde reading and writing, monomorphised per type |
| Data | 6.8 MB | of which about 4.0 MB is pack files compiled in with `include_str!` |

The packs compiled in: 84 `include_str!` sites outside tests, across about 20 crates. By pack folder on disk:
base-physics 1.17 MB (44 sites: `sse-atoms/src/formulas.rs` and others), base-sol 1.11 MB (17 sites, including
the motion tables in `sse-kernel/src/scenario.rs`), base-reference 0.68 MB (4 sites), base-atlas 0.35 MB,
traveller 0.26 MB, sse3-classic 0.10 MB, and 14 smaller ones (base-life, base-tech, base-weather, base-light,
base-surface, base-climate, base-time, base-cosmology, base-nav, base-small-bodies, base-cosmos, base-starters,
base-manifest, base-place). The shell already ships several of these as files in `dist/packs/` and passes them to
the kernel with `load_stack` (`scripts/build-shell.sh`). So base-physics and base-reference are downloaded twice:
once inside the kernel and once as files.

## Alex's requirements (2 Dec, in his words where quoted)

1. Every built-in starting pack comes out, not only the largest tables: "our physics blocks as a data file to
   load? And the default solar systems, etc", and "all the starting packs for constructs too".
2. "we need to version these as we pull them out - we can just update the bits we need and it gets loaded
   automagically".
3. "there is no v4 backward compat" (ruling, 2 Dec): nothing needs to keep old pack versions loadable. A universe
   may record which versions it was made with, for honesty only.

## The shape

- **One file per pack, as now** (`packs/<id>/pack.json`, plus side tables such as `packs/base-sol/motion/*.json`
  as members of their pack). Each already carries `"version"`. Bumping a version is the author's job, and the build
  fails if a pack's content changed without a version bump (the check compares against main).
- **A pack index** written at build time, `dist/packs/index.json`: `[{id, version, sha256, path, bytes}]`. File names
  carry the content hash (`base-physics.3f9a….json`), so Cloudflare and the browser cache them for ever
  (`Cache-Control: immutable`). Only the small index is fetched fresh each visit (`no-cache`, with an ETag).
- **Automatic updates without touching the kernel.** A changed pack is a new hashed file plus a new index entry. The
  kernel file's hash does not change, so browsers keep their cached kernel. On start-up the shell reads the index,
  fetches any pack whose hash it doesn't hold, and hands the kernel the current set. A pack-only change still goes
  through the normal merge to main and Cloudflare deploy, but it is a small asset change, not a new 24 MB kernel
  download for every visitor.
- **Start-up stays quick.** The packs that every first screen needs (physics, reference, sol, time, cosmology) are
  fetched in parallel with the kernel and kept in the browser cache. The rest load the first time a screen needs
  them. Measure the first-open time before and after. The bar is "no slower than today".
- **The kernel side.** Every `include_str!` of a pack becomes a read from the loaded set. A small registry in
  `sse-pack` holds the built-in packs by id. `Kernel::new` starts empty, and a new request
  `provide_packs {packs: [{id, version, text}]}` fills it before any other op (an op that needs a missing pack answers
  `pack_missing {id}`). The crates' `BASE_PACK`, `formulas.rs` and scenario constants become accessors on that
  registry. Native builds (tests, `sse-cli`, golden runs) keep compiling the packs in, behind a cargo feature
  `embedded-packs` that is on for native and off for `sse-wasm`. So every golden, contract and area test runs
  unchanged, and the goldens prove the move changed nothing.
- **Determinism.** Results depend only on the pack text, not on how it arrived. The universe file records
  `[{id, version, sha256}]` for the built-in packs it was made with (state hash unchanged: record, not input). Opening
  a universe made with other versions just uses the current ones and says so once ("made with base-physics 0.1.0;
  now 0.2.0"). No pinning or migration (ruling, 2 Dec).
- **Constructs.** base-ships, base-parts, base-manifest and base-tech follow the same path. Most are already files
  the shell loads; base-tech and base-manifest are also compiled in.

## Steps (each its own commit, one PR, checks green before the next)

1. Registry and `provide_packs` in the kernel; `embedded-packs` feature; native unchanged. Golden run identical.
2. Move base-physics (formulas and pack), base-reference, base-sol (with motion tables) behind the registry; shell
   supplies them. Measure kernel size and first-open time.
3. Move the remaining built-in packs, constructs included.
4. Pack index with content hashes, immutable caching, the version-bump check, and the "made with" note in the
   universe file.
5. Docs: `handover/status`, engine-map entry for "kernel ops before provide_packs", START-HERE rule "large data goes
   in packs, not in the kernel" (already stated).

## Expected result

About 4 MB off the kernel (to roughly 19 MiB), base-physics and base-reference downloaded once instead of twice,
and pack fixes going live without a new kernel download. The serde code (8.4 MB) is a separate, later saving:
reading each type one way only (straight from text, not also via `serde_json::Value`).

## Not in scope

R2 hosting (not chosen, 2 Dec). Splitting the kernel. Store packs (already versioned, `sse4/SSE4-store-packs-design.md`)
change only in that built-in packs now share their index shape.
