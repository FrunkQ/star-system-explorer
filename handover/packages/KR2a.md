# KR2a and most of KR2b: the one kept-results store, kernel side

Track KR (kept results). Design: `handover/design/SSE4-kept-results-design.md` (accepted by Alex 3 Dec 2026, section
11A; it rides in with this package). Built 6 Dec 2026 by the thread "Build the one kept-results store", brought forward
from speed tuning to architecture by Alex's refactor rule of that day ("Always do a major refactor to fix core capability
than work around it") and row 3 of the duplicated-systems review.

## What it does

- **Crate `sse-kept`** (depends on `sse-core` only). A stage is a plain function pointer from one typed record to one
  result (`Stage::WORK`); `sse_kept::get::<S>(&ask)` is the only way to run one. The key is the hash of the stage id and
  version, the kernel stamp, the physics hash, the constants in force and the record. Dates enter only as a `Snapped`
  (`snap`, the power-of-two-seconds ladder whose zero is the universe's present; `rung_at_most`). One store per kernel
  (`Kernel.kept`), put in force for every call beside the physics (`sse_kept::with` inside `sse_physics::with`); outside
  a call nothing is kept. A byte budget (128 MB to start) drops the least recently used by a use counter, never a clock.
  Three modes: `on`, `off` (keep nothing) and `check` (a kept result reused in a later call is worked out again and
  compared; a difference panics naming the stage and key). Counts per stage: hits, misses, held, bytes, dropped, checked.
- **The kernel's own tests run in `check`** (`keep_mode` in `crates/sse-kernel/src/lib.rs`); natively `SSE_KEPT=off|on|check`
  overrides it.
- **Stages moved onto it, each old keep deleted:**

| Stage | Was | Fault it had |
|---|---|---|
| `surface.envelope` | `sse_surface::envelope`'s memo (256) and the kernel's `EnvelopeCache` in front of it (128) | two keeps of one thing; the kernel's sat in front of the physics-scoped memo and outlived a stack load |
| `surface.orbit_atlas` | `Universe.orbits` (8) | keyed by the world's address and date, never its facts: an edit to Mars's mass moved its surface record but not its ground (proved by running, duplicated-systems review second pass) |
| `surface.survey` | `Kernel.surveys` (4) | not cleared on a stack load; the season was written into the kept atlas |
| `climate.orbit` | `sse_climate::Cache` (64) | keyed by the date rounded to the thousand years, built at the unrounded date |
| `climate.land` | `Kernel.land` (8) | not cleared on a stack load |
| `bake.table` | `bake::Cache` (24) | none (it named the physics); now one door with the rest |
| `field.read` | a process-wide `static` list in `radiation.rs` (16) | outlived the kernel and named no physics |

- Two caches with no user deleted: `sse_surface::atlas::TileCache` and `sse_chronicle::DerivedCache`.
- **The season is part of the ask, never set on a kept atlas.** `Atlas::set_year_mean_anomaly` is gone; `Atlas::tile_in`
  and `build_in` take the orbit's mean anomaly, and `Layers::sample` takes the year's phase. A kept survey carries the
  asked date's season beside it (`survey::Kept::tile`).
- **An order-dependent answer fixed.** A full `resolved_system` read gave a world's `stains` whenever its atlas happened
  to be in the cache, so the same read answered differently after a tile read. Stains now come with a read that asks
  for that world's tiles, and only then. The screen's ground read already asks its first three faces with the full
  read (`Session.#readGroundHalves`), so it sees the same stains as before.

## Choices made against the design text, and why

- **The key is streamed into SHA-256 through serde, not canonical CBOR** (`crates/sse-kept/src/key.rs`). A key is never
  saved across builds (the stamp is in it), so it only has to be the same for the same record in one build. Streaming
  builds no CBOR tree per ask and takes a NaN, which canonical CBOR refuses. Every value is tagged and length-prefixed.
- **`check` re-works a kept result once per kernel call, not on every hit.** Facts change between calls, not inside one,
  and a tile read that reuses one atlas 24 times must not build it 24 times.
- **The Orbit atlas, land and climate keep the thousand-year grain KR1 chose with Alex on 3 Dec** (on the world's age
  axis), now applied before the record is made. Moving them onto the ladder is KR2b's grain rows with their error tests,
  and moves core goldens once, on purpose (design section 7). A survey keeps the exact date asked (a new date is a new
  survey: safe, rarely reused) until then.
- **The kernel stamp is the crate version natively.** `Kernel::set_stamp` takes the hash of the wasm bytes when the
  worker gives it; nothing is saved across sessions yet (KR3), so the in-memory store dies with the kernel anyway.
- **No "time saved" counter**: the kernel has no clock (clippy refuses one). The screen's performance readout can time
  calls itself.
- **No new op yet.** The counts, mode and budget are on `Kernel::kept()`; `kept_keys`, `set_keeping` and `kept` on answers
  come with KR2c and the screen store, after the op-table thread's work lands.

## Goldens

None moved: every contract, area and crate golden passes with the store in `check`, so each kept answer was also the
fresh one, and the same goldens pass with `SSE_KEPT=off`.

## Checks

- `crates/sse-kept/src/tests.rs`: order and pressure (the same asks in seeded orders under budgets that drop results all
  the time give identical answers, each equal to the fresh one); the key covers stage, physics, stamp, constants and
  every bit of the record; `check` catches a stage reading outside its record; off keeps nothing; stores nest; a
  refusal is kept like an answer. `time.rs`: rungs nest, snapping either side of the present, no overflow at the ends.
- `crates/sse-kernel/src/kept_tests.rs`: an edited world draws new ground, equal to a fresh kernel's with the same edit
  (red on main: proved by running with the atlas record holding only the address); keep on equals keep off equals check
  for one session's asks of Mars, each asked twice, byte for byte, and every moved stage is reused; stains do not hang
  on what was asked before (red with the old "if it is held" rule).
- `crates/sse-climate/src/tests.rs`: a kept climate is the fresh one at every date in its grain.

## Still outside the store (next)

- **KR2c, the screen**: `kept {key, from_s, until_s}` on answers, `have` on asks, `kept_keys`, one `kept-store.ts`;
  `ground-season.ts`, the session ground keep, `sky-store.ts` (no date, state or stack in its key) and `true-store.ts`
  (no eviction) move onto it. "Keep nothing" in More.
- **Cosmos keeps** in `crates/sse-kernel/src/cosmos.rs`: the cosmology tables, halo cells and grown galaxies, fed
  galaxies, homes, the web's light and the event-tree memo are thread-locals that outlive the kernel; they move after the
  collapse engine's R0 (which edits `cosmos.rs`), as `cosmos.*` stages (KR3).
- `Universe.runs` (formation runs, KR7), `flights::Drawn` (with the flight track), the names memo, the atlas's own stamp
  cache, `sse-nebula`'s `LineCache` and the per-physics `sse_physics::memo` values (which stay a door, design 10.4).
