# Kernel trim audit, 16 Dec 2026 (KS1)

Thread "Find what to trim from the kernel". Asked by Alex on 16 Dec after an outside review: the kernel wasm is
22.99 MiB against Cloudflare's 25 MiB per-file limit (warning line 23 MiB), up from 19.97 MiB on 7 Dec. Measured on
main `81545dac`, built exactly as CI builds it (`wasm-release`, wasm-bindgen `--remove-name-section`, wasm-opt -O3):
**24,103,032 bytes = 22.99 MiB**, the same as CI's own line.

Tools: `twiggy top` on the same build optimised with names kept (`wasm-opt -O3 -g`, code bytes identical), a scan of
the wasm sections, two test builds with the trims below. Generic code is charged to the first SSE crate its name
mentions.

## 1. Where the bytes are

| Part | MiB | Note |
|---|---|---|
| Code | **21.89** | 13,937 functions |
| Compiled-in data | **1.08** | strings, tables, field names; the starting packs and physics blocks left on 3 Dec (BP1) |
| Everything else | 0.03 | |

The kernel is code, not data. Alex's tweak 2 ("split code vs data") settles it: moving more data out can save about
0.05 MiB, because what is left compiled in is a few small tables (below, item 9).

Code, by kind:

| Kind | MiB | |
|---|---|---|
| Reading and writing JSON (serde, every type the kernel takes or gives) | **8.53** | 39% of the code |
| The op door (`Request::route`, the handlers inlined into it, `arg_error`) | 1.21 | |
| Panics and formatting | 0.14 | nothing to gain here |
| Everything else (the physics, the engines, the stores) | 12.03 | |

Inside the 8.53 MiB of serde, the same types are read up to three ways:

| Path | MiB | Who |
|---|---|---|
| from a parsed JSON value (`serde_json::from_value`) | 3.13 | pack loading, argument checks, most crates |
| through serde's buffer for tagged and untagged enums | 2.30 | **1.0 of it is the request enum** (`#[serde(tag = "op")]`), 0.24 the sift predicates |
| straight from JSON text | 1.26 | |
| (types read by two or three paths: what one path each would save) | **1.11** | |

Code by crate (shallow, generics to the first SSE crate named): sse-kernel 5.67, sse-surface 1.52, sse-nav 1.34,
sse-core 0.97, serde_json 0.75, sse-cosmos 0.69, sse-sift 0.61, sse-life 0.60, sse-flow 0.58, sse-weather 0.57, every
other crate under 0.57.

What grew since 7 Dec (Rust lines, shipped and in-file tests): sse-kernel +15.5k, sse-surface +7.2k, sse-nav +2.8k,
sse-physics +2.3k, sse-time +2.1k, sse-pack +1.7k, sse-import-v3 +1.4k, sse-record +1.4k, sse-climate +1.4k. The 3 MiB
is new features' code and their serde, not data and not dead code.

## 2. Dead and superseded code

**Dead Rust costs the kernel nothing.** The release build links with LTO, so a function nothing reachable calls is never
in the wasm. Deleting dead Rust is tidiness, not size. What is in the wasm is everything reachable from the op door.

- Rust functions nothing calls outside tests: 119 `pub fn` (about 1,500 lines), spread thin (the biggest groups in
  sse-surface impacts and atlas, sse-resolve query and harness, sse-light-door). None is in the wasm. Not deleted in
  this PR: each is one line of noise in 40 files for no size, and some are test helpers by intent.
- Every one of the 47 crates is in the kernel's build. No unused crate is left (sse-suite went in TE1; sse-place and
  sse-world are wired).
- Ops no screen calls: 56 of 209 (the `read_*` science reads such as `read_spectrum`, `read_white_dwarf`; the rules
  engine `rules_*`; construct moves `mount_construct`, `split_construct`, `transfer_propellant`; `keep_thing`,
  `fix_names`, `fog_of_war`). They are reachable from the door, so they are in the wasm. They are the documented API
  that Orac, tests and the drive door use, so removing them removes features: question 4.
- Half-landed refactors (the review's "dual highway"): the collapse engine's stages R1 to R7 (haloes, galaxies,
  systems, belts, landforms, caves, rocks still on their own code), dates in years, the per-module body structs, the
  side reads. These are live paths, not dead code: each is deleted by finishing its move, and the move is a refactor
  owned by its thread. Their size in the kernel is modest (old pins and the G0 patch path are small); the win is
  maintenance and one way of doing each thing.
- TypeScript: 12 files nothing reaches from the app (745 lines), and they are tools (the drawing bench) and package
  barrels. The 2D pictures are live and stay (Alex: keep a 2D fallback). The recipe globe renderer (Alex 6 Dec: drop
  it) still runs True through `runtime.ts`, `stage.ts` and `true-run.ts`, so dropping it is a renderer refactor. No
  TypeScript is in the kernel.
- The gpu-surface cave path: TypeScript, live in Wireframe; no kernel bytes.

## 3. Physics as blocks (Alex: "do we need any in the basic engine?")

- **Block definitions are already outside the kernel.** Since BP1 (3 Dec) base-physics, its formula files and every
  other built-in pack load as separate files at startup; 0 bytes of block text is compiled in.
- **The block evaluator must stay**: sse-flow, sse-physics, sse-formula and sse-atoms' evaluating parts are about
  0.4 MiB of directly named code. It is small.
- **Physics still written in Rust is the big part.** The rust-laws ledger (PR 1205) lists 1,082 functions; 395 of
  them stand as their own functions in the wasm, 1.70 MiB, and the rest are inlined into their callers, so the real
  total is likely 2 to 3 MiB. Moving them into blocks ("Move hard-coded physics into editable blocks" owns it) takes
  that code out, but each law then runs through the evaluator: slower per call (the evaluator walks a graph where Rust
  runs a few instructions), and any law whose block sums in a different order moves its goldens (planned, one core
  golden change per batch). Hot inner loops (per tile, per cell, per step) should stay Rust or move to shaders.
- An engine with every law in blocks: about 18 to 19 MiB of kernel, a startup that reads perhaps 1 to 2 MB more of
  block files (cached for ever after the first visit), and runs that are slower where a law sits in a loop. Question 3.

## 4. Ranked trims

| # | Trim | Saves | Risk | When |
|---|---|---|---|---|
| 1 | **Read each request one way** (op table reads a request as a JSON value, picks the op by name, reads each argument as its own type: the reading the argument check already did) | **1.35 MiB** measured | low: same answers, same errors, all tests | **this PR** |
| 2 | **Build slow-path crates for size** (`opt-level = "s"` for importers, packs, records, rules, names, catalogues, op table, serde_json) | **0.94 MiB** measured | low: no arithmetic change; those crates run a little slower | **this PR** |
| 3 | Read every type one way (pack and settings reads from a JSON value only, never also from text) | about 1.1 MiB estimated; **done 19 Dec (SC1): 89,582 bytes measured**. Trim 1 had already taken most of the doubled reading; what was left read about 0.3 MB of types two ways, and the shared text reader stays for the one parse into a value | low to medium; no golden change | done, `sse_core::json::from_text` (handover/packages/SC1-spring-clean.md) |
| 4 | Tagged and untagged enums elsewhere off serde's buffer (sift predicates, flow edits, distributions, trigger effects) | up to 1.3 MiB | medium: some pack formats would change shape | with 3; pack format changes go to Alex |
| 5 | Physics laws from Rust into blocks | 2 to 3 MiB (estimate) | medium: slower where hot, goldens move per batch | owned by its thread; question 3 |
| 6 | Size-build more crates (all but the hot ones: surface, weather, climate, nav, formation, cosmos, core, light, life, field, kernel) | est. 2 to 3 MiB more | medium to high: "s" on everything was 10% slower and failed the Land on a world walk on 3 Dec | question 2 |
| 7 | Remove ops no screen calls | unknown, perhaps 1 MiB | high: removes API features | question 4, recommend no |
| 8 | Finish the half-landed refactors (collapse R1 to R7, seconds, one body view) | small for size, large for upkeep | owned by their threads | now ratcheted (section 5) |
| 9 | Remaining compiled-in tables (pack-contents 24 KB, hazard, shielding, Sol field, V3 tags) to the built-in files | about 0.05 MiB | low | when someone next touches them |

After this PR: **20.70 MiB** (21,702,839 bytes in the test build of this branch), 4.3 MiB under the limit.

## 5. Shrink-only counts added (Alex's tweak 1)

`scripts/audit-old-shapes.py`, ledger `handover/packages/KS-old-shapes.txt`, in `ci.yml` and `scripts/check.sh` like the
other ledgers (per file, may only shrink, `--shrink` after a move):

- **years**: names ending `_yr`, `_myr` or `_gyr` in shipped Rust: **3,454** in 169 files today (the review's 4,923
  counted tests too).
- **bodies**: structs carrying a body's own mass and radius fields: **23** in 19 files today. The review's "42" used a
  rule nobody wrote down; this one is written in the script.

Not added: a shrink-only kernel size. Features must still add code; the guard is the existing size check (warn 23,
fail 25). Question 1.

## 6. Startup fetches (Alex's tweak 3)

The built-in files are 61 content-hashed files listed in `crates/sse-builtin/files.txt`, cached for ever after the
first visit; the index is the only file fetched fresh. A first visit fetches each one the kernel asks for. Folding them
into a few bundles (physics, Sol, reference, the rest) would cut a first visit's requests; it changes the build script
and the kernel's file door, not the kernel's size. Question 5.

## 7. Questions for Alex

Answered 17 Dec 01:33 (Alex: "yes to 1, 3, 4 and 5, not yet to 2, and 6 later"). Done: the warning line is 21.5 MiB
and the start-up files travel as four bundles (KS2). Question 3 is with "Move hard-coded physics into editable blocks"
(RB2b). The 56 ops stay. Trims 2 (more size builds) and 6 (each type read one way) wait.

The questions as asked:

1. Lower the kernel size warning from 23 MiB to 21.5 MiB now that it sits at 20.7? **Recommend yes** (a check change,
   so yours to say; the 25 MiB fail stays).
2. Size-build more crates (trim 6, perhaps 2 to 3 MiB more) after timing the Land on a world walk on the PC?
   **Recommend not yet**: trims 1 to 4 save as much with no speed risk.
3. Physics laws into blocks: move the cold ones (run once per body or per system) and keep per-tile and per-step laws in
   Rust or shaders? **Recommend yes**, in batches with one golden change each, by "Move hard-coded physics into editable
   blocks".
4. Keep the 56 ops no screen calls (they are Orac's and the tests' API)? **Recommend keep.**
5. Bundle the built-in files into about four coarse files for first visits? **Recommend yes**, as a small follow-up.
6. Start trims 3 and 4 (each type read one way, enums off serde's buffer) as the next package? **Recommend yes**;
   anything that changes a pack's shape comes back to you first.
