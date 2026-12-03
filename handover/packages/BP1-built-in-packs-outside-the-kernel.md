# BP1: built-in packs outside the kernel, versioned and loaded automatically

Status: **built** (part one PR 963, part two PR B). Thread "Move starting packs out of the kernel". The 2 Dec plan
(written by "Fix the failing Cloudflare deploy") re-measured on main `57f8ba03` on 3 Dec 2026, 17:00 UTC, and
refreshed. The coordinator approved PR A at once (3 Dec 17:13 UTC: no behaviour or golden change, size risk live);
questions 2 to 5 below went to Alex with the recommendations, and PR B follows them unless he says otherwise.

Alex's requirements (2 Dec): every built-in starting pack comes out ("our physics blocks as a data file to load? And
the default solar systems, etc", "all the starting packs for constructs too"); "we need to version these as we pull
them out - we can just update the bits we need and it gets loaded automagically"; "there is no v4 backward compat".

## 1. Measured today

The kernel as deployed (wasm-release, name section removed, wasm-opt -O3): **25,662,625 bytes = 24.47 MiB**.
Cloudflare's limit is 25 MiB, so **0.53 MiB is left** (CI on main says the same: "kernel is 24.47 MiB"). It was
23.1 MiB on 2 Dec; it grows about 1 MiB a day, so the next large kernel PR or two stops deploys again.

| Part of the shipped kernel | Bytes | Note |
|---|---|---|
| Code | 18.2 MB | after wasm-opt; serde reading and writing is about 8.3 MB of the pre-opt code |
| Data | 7.4 MB | **6.66 MB of it is pack text compiled in with `include_str!`** |
| of which: duplicate copies | **2.61 MB** | a file included from two or three crates is stored once per crate |
| of which: unique pack text | 4.05 MB | 93 files |

Pack text in the shipped kernel, copies counted:

| Pack | In the kernel | Copies |
|---|---|---|
| base-physics (pack + 44 formula files) | 3.01 MB | pack.json x3, every formula file x2 |
| base-reference | 1.40 MB | x2 (sse-reference, sse-kernel voyage, sse-climate) |
| base-sol (pack + motion tables) | 1.31 MB | pack.json x3 |
| base-atlas | 0.35 MB | 1 |
| test fixtures used by non-test code | 0.15 MB | worlds/*.json x2, measured-fields x2 |
| sse3-classic, base-light, base-life, base-weather, base-surface, base-climate, base-time, base-nav, base-cosmology, base-small-bodies, base-cosmos, base-place | 0.44 MB together | base-light and base-cosmos x2 |

Not in the shipped kernel (only in tests or dead code): traveller, base-tech.

Code by crate (pre-opt, generics charged to the first SSE crate they name): sse-kernel 4.0 MB, sse-nav 1.2,
sse-surface 1.1, sse-core 1.0, sse-cosmos 0.9, serde_json 0.8, sse-life 0.8, sse-sift 0.7, sse-weather 0.6, the
other 40 crates under 0.6 each. No single crate is a quick win; serde is the later, separate saving.

Over the wire: the kernel gzips to about 7.5 MB. The 93 pack files gzip to 0.89 MB, and the shell already fetches
the biggest ones (base-physics, base-reference, base-sol, base-atlas, base-time, base-climate, sse3-classic,
base-cosmology), so a first visit adds about 0.68 MB compressed of new files and loses the copies inside the kernel.

## 2. What moves

Everything the kernel compiles in from `packs/` and the few test fixtures that non-test code reads: all 93 files,
physics blocks, default systems (base-sol with its motion tables, starters), reference, atlas and every smaller base
pack. Constructs (base-ships, base-parts, base-tech, base-manifest) are already files the shell loads and are not
compiled into the shipped kernel; they join the same index so there is one list. Store packs are unchanged.

## 3. The one mechanism

- **One crate owns every built-in file:** `sse-builtin`, with one list of paths (`base-physics/pack.json`,
  `base-sol/motion/vsop87a.mer.json`, ...). Every crate asks it: `sse_builtin::text("base-sol/pack.json")`. No other
  crate has a pack `include_str!` (a check in `scripts/check.sh` enforces it).
- **Native builds embed** (feature `embedded`, on for tests, `sse-cli`, golden runs): the list is `include_str!` once
  each. That alone removes the 2.61 MB of duplicates.
- **The wasm build does not embed.** Its first request is `provide_packs {files: [{path, sha256, text}]}`; the
  kernel keeps them for its lifetime. Any other op before that answers `packs_not_provided` (never a silent default).
  A file missing from the set answers `pack_missing {path}`.
- **Versioning is the content hash.** The build writes `dist/packs/builtin/index.json` (`[{path, sha256, bytes, url}]`)
  and copies each file under a hashed name. Hashed files are served `immutable` (cached for ever); the index is served
  `no-cache` (a tiny revalidation each visit). The packs' own `version` field stays as a human label. Changing a pack is
  just a commit: the next deploy publishes a new hashed file and index entry, browsers fetch only that file, and the
  kernel file is byte-identical, so nobody re-downloads 24 MB for a data fix. That is "update the bits we need and it
  gets loaded automagically".
- **Loading:** the kernel worker fetches the index and the files in parallel with the wasm itself, then sends
  `provide_packs` before `hello`. The shell's own fetches of base-physics and the rest hit the same URLs, so each file
  downloads once.
- **Offline and repeat visits:** as today, the browser cache holds everything (no service worker exists now). With
  immutable hashed files, a repeat visit needs only the index check. A full offline mode is a later, separate choice.

## 4. Determinism, goldens and tests

- Results depend only on the bytes, not how they arrived. Native tests keep embedding, so every golden, contract and
  area test runs unchanged and proves the move changed nothing.
- The JavaScript contract runner and the Node harness provide the files from disk before their first request, and
  must still give byte-identical responses; that is the test that the wasm path equals the native one.
- A build check that every index entry's sha256 matches its file, and that the list in `sse-builtin` and the index
  are the same set.
- A universe file records the built-in set's hash (record only, not input; no pinning, no migration, per the 2 Dec
  ruling). Opening one made with another set says so once.
- Engine-map entry: "the wasm kernel answers nothing before `provide_packs`; built-in text is fixed for the
  instance's life, so a pack update takes effect on the next load".
- Unchanged by this: which packs are on the stack and what users can edit. Reading base blocks from the stack in
  force (edits-reach ER3a) stays its own later package; this move makes it easier.

## 5. Order of work: two PRs

1. **PR A, one copy of each file (urgent).** Add `sse-builtin` with the embedded list; route all 93 call sites through
   it; move the stray fixtures into a crate data folder; add the no-stray-`include_str!` check. Behaviour identical,
   goldens unchanged. Frees about **2.6 MB, kernel to about 21.9 MiB**. Carries this scope into
   `handover/packages/BP1-...md`.
2. **PR B, packs fetched.** Wasm build without `embedded`; `provide_packs` and its two error answers; the index with
   hashed files and cache headers (`dist/_headers`); the worker loads them; contract runner and harness provide from
   disk; universe records the set hash; engine-map and status lines. Frees the remaining **4.05 MB, kernel to about
   18.1 MB (17.2 MiB)**, then measure first-open time against today ("no slower" is the bar).

Total: about 6.6 MB off, roughly 7.8 MiB of room under the limit, and pack fixes go live without a new kernel.
Later and separate, only if room runs short again: serde reading each type one way (part of 8.3 MB).

## 6. Questions put to Alex (3 Dec), with the recommendation PR B follows unless he answers otherwise

2. A pack's version is its content hash; no "remember to bump" check; `version` stays a label. (Yes.)
3. The wasm kernel refuses work, in words, when its packs are missing; no compiled-in fallback. (Yes.)
4. Offline: the browser cache as today; a full offline mode later. (Yes.)
5. The serde saving waits until room runs short again. (Park.)

## 7. Log

### PR A: one copy of each built-in file (3 Dec 2026)

- New crate `sse-builtin`: `FILES`, every built-in file by repository path (93: the base packs, the motion tables,
  the fixtures scenarios ship with), each `include_str!` once; `text(path)` and `paths()`.
- 103 reads in 19 crates now call `sse_builtin::text`. Constants that held the text became functions (the text will
  be fetched at run time in part two): `sse_reference::base_pack()`, `sse_light::table::base_light_json()`,
  `sse_light::emit::base_physics()`, `sse_cosmos::model::base_cosmos_json()`, `sse_life::scenario::worlds()`,
  `sse_atoms::formulas::files()` (the family list is `FAMILIES`), the kernel's `earth_orientation()` and
  `spin_elements()`; `MOTION_TABLES` now lists paths. Test code keeps its own `include_str!`: it never ships.
- Gate: `sse-builtin`'s test `no_crate_compiles_in_its_own_copy_of_a_built_in_file` refuses a pack or fixture
  `include_str!` in shipped code outside the crate (a file ships up to its first `#[cfg(test)]`; test files are
  skipped).
- Goldens unchanged (same text, same results). Kernel after wasm-opt: 25,662,625 to 23,273,700 bytes (24.47 to
  22.20 MiB); data 7.42 to 5.02 MB. Gate seen red with one pack `include_str!` put back in `sse-small`.
- `scripts/audit-side-doors.py` counts `sse_builtin::text("packs/...")` as the pack read `include_str!` was and
  skips `sse-builtin` (storage, not a reader), so the ledger is unchanged. The light pack text is
  `sse_light::table::base_light_json()`, like `base_cosmos_json()`.

### PR B: packs fetched, not compiled in (3 Dec 2026)

- `crates/sse-builtin/files.txt` is the one list. `build.rs` writes the table from it: native builds, and any wasm
  build without the `fetched` feature (the converter), compile each file in once; `sse-wasm` turns `fetched` on, so
  the browser kernel holds only the paths. `provide(path, text)` keeps a file for the kernel's life; `missing()`
  lists what is not there yet. Native tests and every golden run are unchanged.
- `sse-wasm` exports `builtin_missing()` and `provide_builtin(path, text)` (not kernel ops: the op list and the
  contract are unchanged).
- `scripts/build-builtin.mjs <dir>` writes `<dir>/builtin/index.json` and `builtin/files/<sha256:16>-<name>`, beside
  the kernel glue: in `packages/kernel-client/wasm` (build-wasm, build-harness), `tests/harness/pkg` and
  `packages/shell/public/kernel` (build-shell always writes it fresh). `dist/_headers` marks `builtin/files/`
  immutable; the index keeps the host default (checked each visit). A pack-only change leaves the kernel file
  byte-identical, so browsers keep their cached kernel and fetch only the changed file.
- `packages/kernel-client/src/builtin.ts`: `readBuiltin(jsUrl)` starts the downloads when the worker starts (in
  parallel with compiling the kernel; Node reads `file:` URLs from disk) and `provideBuiltin` hands them over before
  `new Kernel()`. A missing file stops the worker with `init_failed` in words ("the kernel's built-in packs did not all
  load ..."), never a silent default. The harness page, `run-node.mjs`, the bench and the timing scripts provide the
  files the same way.
- Engine rule: the browser kernel reads nothing before its built-in files are provided, and their text is fixed for
  the instance's life, so a pack update takes effect on the next load.
- Measured: kernel after wasm-opt 19,225,870 bytes (**18.34 MiB**, from 24.47 on main this morning). Compressed for
  the wire: kernel 6.18 MB (was 7.47), built-in files 0.90 MB, so a first visit is about 0.4 MB lighter. Handing the
  93 files over takes 12 ms in Node. The JavaScript contract run (380 responses), the harness in Node and Chromium
  (every engine scenario) and the shell's U-checks in Chromium are identical to native. With base-physics taken out
  of the index the contract run fails with the missing-file message (seen).
- Not done here: the universe file recording the built-in set's hash (record only; next time the export is touched),
  and the shell's own copies of base-physics, base-reference and base-sol in `packs/` are still separate URLs from the
  kernel's (as before this change, when the kernel carried them inside).
