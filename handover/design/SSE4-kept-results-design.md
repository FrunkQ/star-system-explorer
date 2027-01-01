# SSE4: one kept-results store (track KR, package KR2)

Design only. Written 2 Dec 2026 by the thread "Design the kept-results store" (Fable), from main at `d2403749`.
Status: **accepted by Alex 3 Dec 2026 (section 11A). A finished design, not built yet**: Alex, 2 Dec 14:49 UTC
(cmsg_01GfHXPYo5jriztTyorb19BHLotYPUCnFNMPQJfZJs9tLn), "all the speed is meaningless until we have the full physics
and render running. No point in tuning something half built, so aim for low hanging fruit initially." It rides in the
first code PR that uses it (no documents-only PRs). Track status is kept by the speed plan's thread in
`handover/status/kept-results.md`.

Asked for by Alex, 2 Dec 2026: "we 'save the middle work' as 'done' and do it once if it will not change
significantly again... attach a 'timeframe relevance' to it and only recalc if that threshold is passed... One simple
general system that can be reused, and is elegant and well architected, as this could be a HUGE blast if it starts
failing." He agreed the speed plan in full the same day (https://claude.ai/artifact/SBPBos2rmpv41a2WZMG7JB), which
includes snapping the date to each result's time grain before working it out.

Reads with: `SSE4-time-scales-design.md` (the one time axis, lines, streams and marches, each process's own time),
`SSE4-edits-reach-design.md` (the physics in force and its hash, ER7), `SSE4-world-pictures-design.md` (the screen's
picture store and budgets), `SSE4-sky-backdrop-design.md`.

---

## 1. The short answer

One small crate, `sse-kept`, and one rule for using it.

1. **A stage is a plain function from one typed record to one result.** The record holds every fact the stage reads.
   The stage is handed nothing else, so it has no way to reach the universe.
2. **The record is the key.** A result is filed under the hash of its stage, its record, the physics in force and the
   kernel build. Change any fact it read and it is a different key. Nothing is ever "invalidated"; an old result is
   simply never asked for again and falls out when memory is needed.
3. **Time enters a record in one form only: a snapped date.** The date asked for is moved to the start of its time
   grain before the record is built. The answer for any date in the grain is defined as the answer at the grain's
   start. So it is the same answer kept or fresh, first or tenth, on this machine or another.
4. **A grain is the stage's own time times a stated fraction, rounded down to a rung of one fixed ladder.** The own
   time is the `tau` every time-dependent process already declares (TP4, on main). This is Alex's "timeframe
   relevance", and it is physics, not a typed number.
5. **Every answer says how long it is good for.** The kernel returns the key and the date of the next grain edge
   with each result. A screen redraws when the key changes or the clock passes that date, and for no other reason.

Everything else follows from those five: the byte budget, saving the sky, running picture work on other kernel
workers, and the checks. A stage that is not declared is worked out exactly every time, as today, so this is adopted
one stage at a time and a mistake is one stage's bug.

The guarantee, stated once: **keeping can only change how long an answer takes, never what it is.** Section 6 says
how that is enforced and how a break would be caught.

---

## 2. What is kept today (read from the code, not run)

Seventeen separate keeps, each with its own key, its own size and its own rule for going stale. None has a check that
keeping leaves answers alone.

| # | Where | Keeps | Key today | Size | Becomes |
|---|---|---|---|---|---|
| 1 | `sse_physics::memo` | one value per name per physics (emit base, planet heat, shade factors) | a static name | no limit | stays as the door for these; built on the store so its bytes are counted |
| 2 | `sse_surface::envelope` (PR 883) | a world's envelope | JSON text of the settings and the world | 256 | stage `surface.envelope` |
| 3 | `adopt::EnvelopeCache` | the same envelope again, in the kernel | the whole `Body`, compared field by field | 128 | deleted |
| 4 | `adopt::OrbitCache` | a world's Orbit atlas (plate run) | text; date rounded to the Myr | 8 | stage `surface.orbit_atlas` |
| 5 | `sse_climate::Cache` | Orbit-level climate | text; the raw date as a float | 8 | stage `climate.orbit` |
| 6 | `Kernel.land` | land and coasts by latitude | body and date | list | stage `climate.land` |
| 7 | `survey::Cache` | recent surveys | text | 4 | stage `surface.survey` |
| 8 | `bake::Cache` | tables baked for the renderer | id, subject JSON, size, physics hash | 24 | stage `bake.table` |
| 9 | `Kernel.runs` | formation runs | system address | no limit | stage `formation.run` (KR7) |
| 10 | `flights::Drawn` | solved flight logs | per system | no limit | later, with the flight track |
| 11 | `sse_cosmos::web::Cache`, `remains::Cache`, `with_event_memo` | the halo walk and event trees | made new inside each call; halo cells and grown galaxies are kept per session | one call | stages under `cosmos.*` (KR3) |
| 12 | `sse_chronicle::DerivedCache` | flow outputs by address, kind and input hash | already a hash of inputs | no limit | folded when next touched |
| 13 | `sse_surface::atlas::TileCache` | nothing; it is not used | | | deleted |
| 14 | Session ground keep (WP1, `session.ts`) | level-0 ground answers | system, body, branch, state | 8 worlds | the screen store, by kernel key |
| 15 | `ground-season.ts` (PR 926) | which season a picture is for | a twelfth of the year, worked out in TypeScript | | deleted; the kernel's "good until" replaces it |
| 16 | `sky-store.ts` | stars, glow, galaxies from a place | place and date | 8 places | the screen store, by kernel key; saved (KR3) |
| 17 | Weather keyframes (PR 920) | weather pictures a day apart | world and day | per world | the screen store, by kernel key |

Three faults this survey turned up, and one it got wrong. Each is the kind of thing the store exists to stop.

- **F1. The Orbit atlas can depend on what was asked first.** Its key rounds the date to the Myr, but the atlas is
  built at the unrounded date (`adopt.rs` `orbit_atlas`, `detail.rs` `orbit_key`). Two dates in the same Myr share
  one entry, built for whichever came first. This is "reuse it until it seems old", in the kernel today. The builder
  should confirm it with a two-order test before fixing it.
- **F2. The same thing happens to seasonal ground on the screen.** The kernel draws at the campaign's exact now; the
  screen keeps that picture for a twelfth of a year. The picture for a season is whichever day it was first drawn.
- **F3. The climate keep misses whenever the clock moves.** Its key holds the raw date, so a new second is a new key.
  It is safe and nearly useless, and it holds 8 worlds where Sol has 42.
- **F4, withdrawn.** Five call sites make a new `web::Cache`, and this note first took that for most of the 18.8 s
  galaxy read. Measured by the starfield thread, it is not: with one shared cache wiped, the repeat read is still 2.3
  to 2.4 s, and the read touches only 454 lattice values. The cold cost is building halo cells and growing galaxies
  the first time, which are already kept per session. What the store adds for the sky is saving across restarts.

---

## 3. The design

### 3.1 A stage

```rust
// crate sse-kept: depends on sse-core only, so every physics crate can use it.
pub trait Stage: 'static {
    const ID: &'static str;      // "surface.orbit_atlas"
    const VERSION: u32;          // raised when a code change alters this stage's answers
    type Ask: Serialize;         // the typed record: every fact the stage reads
    type Out: Weigh + Send + Sync + 'static;   // the result; Weigh gives its bytes
    const WORK: fn(&Self::Ask) -> Self::Out;   // a plain function, not a closure
}

pub fn get<S: Stage>(ask: &S::Ask) -> Arc<S::Out>;   // the only way to run a stage
```

- `WORK` is a function pointer. It cannot capture a variable, and it is not a method, so there is no `self` to hold
  the universe. Stages live in the physics crates, which sit below `sse-kernel` and cannot name `Kernel` or
  `Universe`. What the stage can see is its record, and that is the whole of the "by construction" guarantee.
- The kernel builds the record from the universe (cheap reads of facts), then calls `get`. Building the record is the
  part that is never kept, so it must stay cheap. A record builder that is slow is itself a stage with its own record.
- A stage may call `get` for another stage. The inner ask is a field of the outer record, so the outer key covers
  everything the inner one read. A loop is impossible: a record cannot contain itself.
- A stage that can fail returns a `Result` as its `Out`; a refusal is kept like any answer.

### 3.2 What may be in a record

1. **Facts, never pointers to facts.** The record for a sky holds the authored stars near the place, not "the
   chronicle". The record for ground holds the world's own numbers, not its address.
2. **No date except a `Snapped`** (3.3). An age, an epoch or a phase inside the record is worked out from the snapped
   date by the record builder. A raw date hidden in a float (today's `Body.age_gyr`) makes every second a new key:
   safe, but nothing is ever reused. The readout shows hit rates per stage, so this shows up at once.
3. **Anything read from a pack that the physics hash does not cover is named by its content hash**: a real star
   catalogue, a name scheme a result prints.
4. Plain data only, hashed as canonical CBOR (`ContentHash::of`, as the chronicle does). A float is hashed by its
   bits. Two machines that parse a number differently get different keys, which is a miss and never a wrong answer.

The two things a stage can reach that are not in its record are both put in the key by the store itself: the physics
in force (`sse_physics`, by its hash) and the constants in force (the per-call `Constants` handle, by its bits, since
a law can carry a date).

### 3.3 Time

**First choice: keep a line, not a snapshot.** The time design already says a march must end up as a table against
time on the subject's own grid, read at any date. That table is a timeless kept result: one record with no date in it,
worked out once, exact at every date. A star's life, a world's thermal history and (KR7) its composition are lines.
For these there is no grain and no stepping. This is the best form of "save the middle work", and most slow physics
should take it.

**Second choice: a snapshot with a grain**, for a result that has no line form: ground built at an epoch, a climate,
a sky from a place, a weather picture.

- **The ladder** is powers of two seconds: rung `n` is 2^n s, for n from 0 to 62. Rung 21 is 24 days, rung 25 is
  1.06 years, rung 35 is 1,090 years, rung 45 is 1.11 Myr. One ladder for every stage, whole numbers only. Each rung
  divides the next, so grains nest: snapping to a fine rung and then a coarse one is the same as snapping to the
  coarse one. Named rungs (day, year, Myr) do not divide each other and would not nest. Screens show a rung in words
  ("about a year").
- **The ladder's zero is the universe's present** (`time.present_s`, the one anchor every universe has). A campaign
  that starts at the present starts on the edge of every grain, so Sol today is worked out for exactly today, and
  results asked for at the present do not move when this lands.
- **Snapping** is whole-number arithmetic on `UniverseTime`: the latest edge at or before the date
  (`div_euclid`), on either side of the present. Nothing here is a float.
- **A stage's grain** is `rung_at_most(fraction × tau)`: the largest rung no longer than a stated fraction of the
  process's own time. `tau` is the block or equation the process already declares in `base-time` (TP4), evaluated on
  the coarse facts of the record. Ground uses its resurfacing time, a season uses the world's year, a sky uses the
  time its brightest neighbours take to move by a pixel. A world with a 12-year year gets a longer season grain than
  one with an 88-day year, from the same line of data.
- **The grain may depend on the date**, through coarse facts only: which phase of its star's life line the date falls
  in, for example. A star near its end changes in thousands of years, so the rung steps down there. The grain is still
  a pure function of the record and the date asked, and that is all correctness needs.
- **`Snapped`** is a type only `sse_kept::snap` can make: the snapped date and its rung. A stage that takes time takes
  a `Snapped`. There is no way to hand it the unsnapped date.
- **No grain declared means exact**: orbits, positions, ships, the record, anything a click writes. They are not
  stages and nothing about them changes.
- **Deep time** (past 292 Gyr, TP9) has no seconds to snap. Dated stages there are worked out exactly and not kept,
  until TP9 defines its own ladder.

Each grain is one fudge register row: the stage, its fraction, the tolerance it claims, and a test that works the
stage out at both ends of a grain at the worst case (the fastest change the test can find) and fails past the
tolerance. The fraction is data in `base-time` beside `tau`, cited and editable like any block setting.

### 3.4 The key

```
key = SHA-256 of canonical CBOR of
      (stage ID, stage VERSION, kernel stamp, physics hash, constants in force, the record)
```

- **Kernel stamp**: the hash of the kernel's own wasm bytes, worked out once by the worker when it loads. Any change
  to any kernel code is a new stamp, so a saved result from an older build can never be a hit. This is strict on
  purpose. In the alpha every deploy empties the saved store; loosening it to the stage's own `VERSION` is a later,
  measured choice. Native builds keep nothing between runs and use the crate version.
- An edit to the physics is a new physics hash. Un-doing the edit returns to the old keys and the old results, if they
  are still held: ER7's "edit then un-edit returns the first universe bit for bit" for free.
- An edit to a world changes that world's records and no others. Pictures of untouched worlds stay.

### 3.5 The store

One per kernel, put in force for each call beside the physics (`sse_kept::with`, the same pattern as
`sse_physics::with`). Outside a call there is no store and every stage is worked out fresh, so a physics crate's own
unit tests run with nothing kept.

- A map from key to `(result, bytes, last use, good until, stage)`. `last use` is a counter, never a clock.
- **A byte budget**, set by the shell from the device tier (`set_keeping`). Past it, the least recently used entry is
  dropped. Dropping never changes an answer; it only costs time later. Starting numbers, to be measured: phone 48 MB,
  laptop 128 MB, desktop 384 MB for each kernel (256 since MEM1, 31 Dec 2026).
- A stage is worked out with the store unlocked, so it can ask for others. If two threads work out the same key (native
  tests only), the first to finish is kept and both hold equal answers.
- **Three settings**: `on`; `off` (dates are still snapped, nothing is kept: the "Keep nothing" switch); `check`
  (every hit is also worked out fresh and compared byte for byte; a difference is an error naming the stage and key).
- Counters per stage for the performance readout: hits, misses, bytes held, time saved, and `check` mismatches.

**A bulky result is held in one place.** A stage says where its result lives: `Kernel` (middle work: envelopes,
atlases, climates, the halo walk) or `Receiver` (what is handed to the screen: ground tiles, sky points, weather
pictures). A `Receiver` result is handed over as packed numbers with its key and is not also held in the kernel, so a
world's ground is not in memory three times. The screen sends the keys it holds with its ask (`have`), and the kernel
answers "you have it" without doing the work or sending the bytes.

### 3.6 "Good until": what a screen is told

Every answer from a stage carries `kept: { key, from_s, until_s }`. `until_s` is the earliest next grain edge of the
stage and of every stage it used; a timeless result has none. This is the "timeframe relevance", attached to the
result, as Alex put it.

The one rule on the screen side: **ask again when the universe's state changes or the clock passes `until_s`, and
draw again only if the key that comes back is new.** One cheap op, `kept_keys`, answers the keys for a whole system
at a date without doing any work.

This replaces `ground-season.ts`, the ground keep's state key, the sky store's place-and-date key and the weather
keyframe bookkeeping with one screen store (`kept-store.ts` in `ui-contract`, grown from `picture-memory.ts` and its
budgets). The screen never builds a key; it only holds the ones the kernel gave it.

### 3.7 Working a stage out somewhere else (KR4)

A stage needs its record, the physics in force and the kernel code. It does not need the universe. So picture workers
are **kernels with a stack loaded and no universe**: the main kernel builds the record and the key (cheap), posts the
record to a worker, and the worker runs the stage and sends the packed result straight to the screen.

- The main kernel is then free for clicks and edits the whole time.
- A worker is far smaller than a second full kernel, because it holds no universe. The 250 MB a kernel in the speed
  plan is the full one; KR4 measures the real figure.
- A worker has its own small store for the middle work its stages need. A world always goes to the same worker (its
  address picks one), so that middle work is warm there.
- Two to four workers on a desktop, one on a phone, as agreed.

This is why the record must hold facts and not pointers: it is the same property that makes keeping safe.

### 3.8 Saving (KR3)

A stage may also say `save`: its result can be packed to bytes and read back. The saved form is `(key, stage, bytes,
hash of the bytes)`. Reading one back is just another hit, and only an exact key match can be a hit.

- **In the browser on desktop**: IndexedDB, behind the screen store, with its own cap (2 GB, the figure Alex accepted
  for world pictures) and oldest-used dropped first. A place's sky is found again in any universe with the same seed.
- **With the universe file**: a `kept` section listing saved results for the places the campaign has been, sky first,
  the newest 16 places. On open they are offered to the store. A stale one (older kernel stamp, edited physics) can
  never match and is left out of the next save.
- The hash of the bytes catches a damaged file. It does not stop someone planting a wrong sky in a file they share.
  See question 3.

### 3.9 Waits by use, more than one detail, and warming (Alex's direction, 2 Dec 14:45 UTC)

Alex, cmsg_01GfHXPYo5jriztTyorb19BHFvSdi8bHpTSPJhbiR7g9Fj: "Play" should feel immediate, a revisit should be fine,
a first visit may resolve detail, "Create" may show progress or let the user watch it happen, the cache may be saved
for a faster restart, and "Prime worlds" a GM marks could get far more maths with saved results. A direction, not
decisions. The store already allows each of these; this section says how, so nobody builds a second mechanism.

- **Play never waits on a stage.** The screen keeps drawing the result it holds until the next key's result has
  arrived, then swaps. Missing work is asked for in the background (3.7); the clock does not stop for it.
- **Revisits are hits.** In the session from the stores; after a restart from saved results (3.8), which is why
  saving is part of the key and the packed form from the first package and not added later.
- **Detail is a fact in the record.** The level, the sample count and any "more maths" setting are fields of the ask,
  so one world can hold results at several details side by side, each under its own key. A rough result is a different
  stage answer, not a worse copy of the fine one, and a screen may show the rough one while the fine one is worked out.
- **Prime worlds** would be a mark on a world that its record builders read as a higher detail, and a `save` rule
  that always keeps those results with the universe file. No change to the store.
- **Warming.** `kept_keys` (3.6) lists what a system needs at a date; the shell hands the ones it does not hold to
  the picture workers, worlds in view first, then the worlds the GM has opened most. The GM's usual ground is then
  ready before the click.
- **Create and setup** (ageing a system, growing one) are asked for on purpose and may take seconds with progress
  shown. A long stage can report steps as it goes; what it reports is presentation and is not part of the kept result.

---

## 4. What it looks like in use

Today (`adopt.rs`, shortened):

```rust
let key = orbit_cache_key(env, seed, epoch_gyr, opts);          // rounds the date
let a = orbit_atlas_with(s, body, seed, epoch_gyr, opts)?;      // builds at the unrounded date
```

With the store:

```rust
let when = sse_kept::snap(at, OrbitAtlas::grain(&coarse, at), present);
let ask  = orbit_ask(&universe, &body, when);     // the record, built at the snapped date
let atlas = sse_kept::get::<OrbitAtlas>(&ask);    // kept or fresh: the same bits
```

A new piece of physics that wants its work kept does three things: writes its record type, names its `tau` and
fraction in its process declaration (or keeps a line and needs neither), and moves its body into `WORK`. It gets
keying, the budget, the readout, the checks, saving and worker kernels without writing any of them.

---

## 5. Grains to start with

Each is today's behaviour restated, not a new approximation, except where marked. The builder sets the fraction from
the error test; these are the rungs they should land near.

| Stage | Own time | Rung it lands near | Today |
|---|---|---|---|
| Envelope, baked tables, formation run | none: timeless | | kept without a date |
| Orbit atlas, ground tiles, survey | resurfacing time | 2^44 s, 0.56 Myr | 1 Myr, with fault F1 |
| Climate at Orbit level, land by latitude | time for the star or the air to change it | set by the test | raw date, fault F3 |
| Snow, sea ice and frost on the ground | the world's year, one twelfth | 2^21 s (24 days) for Earth | a twelfth of a year, with fault F2 |
| Weather picture | the world's day | already asked by whole day number; no date in the record | one day |
| Sky from a place: stars, glow, galaxies | time for the nearest bright stars to move a pixel | 2^34 to 2^35 s, 540 to 1,090 years | new: 1,000 years agreed |
| Halo walk and event trees | the galaxy's own time | 2^45 s or coarser | new |
| Composition, air that ages, interior heat, star evolution (KR7) | lines where they can be | none | not built yet |

---

## 6. The failure story

How a wrong answer is prevented, and how one would be caught if prevention failed. In order of strength.

1. **By construction.** A stage is a plain function of its record (3.1). A date can only be a `Snapped` (3.3). The
   screen cannot build a key (3.6). The two outside doors a stage has are in the key (3.2).
2. **An audit that only shrinks.** The physics crates still hold `static`, `thread_local!` and `OnceLock` values,
   which a stage could read without the key knowing. `scripts/audit-side-doors.py` grows a list of them per stage
   crate; the count may go down and never up (ER7 already asked for this audit).
3. **`check` is how tests run.** `cargo test` puts the store in `check`: every reuse in every test is worked out again
   and compared. One wrong hit anywhere in the suite is a red test naming the stage.
4. **Keep on equals keep off, in CI.** The golden harness and the Sol tests run once more with the store `on`, against
   the same golden hashes as the main run (which reuses nothing). Same hashes, or red. This extra run is the fast
   one, so it adds little to CI. It is this thread's own test line in `ci.yml`.
5. **Order and pressure.** One test replays the same set of asks in several seeded orders with a budget so small that
   entries are dropped all the time, and requires identical answers. This is the test F1 would have failed.
6. **Shadow checks in development builds.** One hit in every few hundred is worked out fresh in the browser and
   compared. A mismatch drops the entry, shows in the readout, and is logged with the stage and key.
7. **"Keep nothing"** in More, Performance: the store goes `off`. If a picture changes when it is switched, that is a
   bug report with a one-line reproduction.
8. **Every grain has an error test** (3.3), so a grain that is too coarse fails in CI, not on screen.
9. **Opt in.** Nothing is kept until its stage is declared. The first three stages land alone and bake before the rest
   move.

What is left over, honestly: a stage whose record builder reads a fact and forgets to put it in the record. The
record builder lives in the kernel and can see the universe, so the compiler cannot stop this. Checks 3 to 6 catch it
only when a test or a session changes that fact between two asks. The guard is habit plus review: the record builder
passes the stage nothing but the record, so a forgotten fact is one the stage cannot use at all, and its answer is
visibly wrong at once, not subtly stale later.

---

## 7. What changes for answers and goldens

The speed plan says "expected golden change: none". That is true for anything asked at the universe's present, which
sits on every grain edge by 3.3. It is not quite true elsewhere:

- A dated ask away from the present moves to its grain's start. Ground asked for at 3.9 Gyr is worked out up to
  0.56 Myr earlier. Contract lines like that move once, on purpose, and are listed in the package log.
- Fixing F1 and F2 makes answers that depended on asking order stop doing so. Any golden that had pinned the
  first-asked value moves once.

After that, a golden moves only when the physics does.

---

## 8. Packages

One builder, kernel lane, in this order. Each is one PR or part of one; none is documents only.

| Package | What | Golden |
|---|---|---|
| **KR2a** | Crate `sse-kept`: `Stage`, `get`, `Snapped`, the ladder, the store with budget and the three settings, the readout counters, the `check` default for tests, the order-and-pressure test. First stage: `surface.envelope`, replacing keeps 2 and 3. | none |
| **KR2b** | `surface.orbit_atlas`, `surface.survey`, `climate.orbit`, `climate.land`, `bake.table`; keeps 4 to 8 and 13 go. Grain rows and their error tests. The `on` run in CI. | core, small, on purpose (section 7) |
| **KR2c** | `kept` on answers, `have` on asks, `kept_keys`; the screen store; keeps 14 to 17 move onto it; `ground-season.ts` goes. "Keep nothing" in More. | none |
| **KR3** | `cosmos.*` and the sky stages; saving in IndexedDB and the universe file. | none |
| **KR4** | Picture workers: kernels with no universe, records posted to them. Memory measured. | none |
| **KR7** | Lines and grains for composition, air that ages, interior heat, star evolution, formation runs, as each is built. | by area |

KR2a is safe to merge on its own: with one stage declared, everything else behaves as today.

---

## 9. What could be wrong

- **Record building may cost more than expected.** Weather's fixed 80 ms an ask is probably this already. If building
  a record means resolving a system, the resolved system must itself be a kept stage keyed by the state hash. KR2b
  measures it.
- **Hashing big records.** A record should be kilobytes. A stage that wants megabytes of input is asking for a
  nested stage; the readout shows key time per stage.
- **The strict kernel stamp** throws saved skies away at every deploy. Fine for the alpha; revisit before 4.0.
- **Powers of two are odd to read.** They are for the machine. Nobody types one: a builder gives a fraction, a GM
  sees "about a year".
- **Memory numbers are guesses** until measured on the phone.
- **Stepping at grain edges can show**, for example snow that jumps every 24 days in Play. That is presentation's
  job, by the snappy-first ruling: the shader carries the picture between two kernel answers, as PR 920 does for
  clouds. The facts stay stepped and exact.

---

## 10. Routine choices (for the coordinator; built as recommended unless told otherwise)

1. Ladder of powers of two seconds, zero at the universe's present.
2. Prefer a kept line to a grain wherever the physics has a table against time.
3. Kernel stamp is the hash of the wasm bytes.
4. `sse_physics::memo` stays as a door and is built on the store.
5. Tests run in `check`; CI adds one `on` run of the golden harness and Sol tests.
6. Picture workers hold no universe.
7. Starting budgets 48, 128 and 384 MB a kernel, measured in KR2b.

---

## 11. Questions for Alex

1. **Answers away from the present move once, by up to one grain, when this lands** (section 7), and two
   order-dependent answers get fixed. Goldens for those lines are re-blessed on purpose. Recommended: **yes**. It is
   the price of the guarantee, paid once.
2. **Stepping may be visible at grain edges** (snow every 24 days, a sky every 500 to 1,000 years). Should the shader
   smooth between two kernel answers where it shows, as it does for clouds? Recommended: **yes**, case by case, and
   only when one is seen to jump.
3. **Should a universe file that is shared or published carry kept results?** A saved sky saves 35 s on first open,
   but a shared file could carry a wrong one that the key cannot detect. Recommended: **keep them in local saves,
   strip them on publish to Explorers** for now; the first open of a downloaded universe pays the wait once.
4. **Should saved results survive a new kernel build?** Strict (recommended **for now**): every deploy empties the
   saved store, so nothing stale can ever load. Looser, by stage version, saves waits after an update but relies on
   builders remembering to raise a number.

### 11A. Alex's answers, 3 Dec 2026 21:18 UTC

"Yes as long as not too heavy processing. No to new kernel - just easier to manage. Particularly in dev"
(cmsg_01GfHXPYo5jriztTyorb19BHRAG8J36DP6oVhpUgXS6NBp). Read as:

1. **Yes.** Answers away from the present move once and are re-blessed on purpose.
2. **Yes, as long as it is not heavy processing.** Smoothing between two kernel answers is shader work only, case by
   case; if hiding a step would need real sums, leave the step.
3. **Yes.** Kept results stay in local saves and are stripped on publish to Explorers.
4. **No**, saved results do not survive a new kernel build: the strict stamp stands, because it is easier to manage,
   in development most of all.

The "not too heavy" condition is taken to cover the whole design: the store's own work (building records, hashing,
the checks) must stay a small share of what it saves, and the readout shows it per stage.

---

## 12. Picking this up without the chat

- Brief: project files `sse4/perf-probe/KR-briefs.md`. Speed plan and measurements: the artifact linked at the top;
  probe and data in `sse4/perf-probe/`. The speed plan's owner thread is "Assess speed for real-time pictures".
- Alex's words: cmsg_01GfHXPYo5jriztTyorb19BH5fPSRuRPVnDQgDdPAfHE2u (save the middle work) and
  cmsg_01GfHXPYo5jriztTyorb19BHS8uyFTxGKRNa9BbT8kqT6M (agrees the speed plan).
- Nothing here was run. Section 2 is from reading main at `d2403749`; fault F1 in particular wants a test before a fix.
- Code to read first: `crates/sse-physics/src/lib.rs` (`memo`, `with`, `in_force`), `crates/sse-kernel/src/adopt.rs`
  (the orbit and envelope caches), `crates/sse-climate/src/climate.rs` (`Cache`, `key`), `crates/sse-kernel/src/pace.rs`
  and `packs/base-time/pack.json` (process declarations and `tau`), `packages/ui-contract/src/session.ts` (ground
  keep), `sky-store.ts`, `picture-memory.ts`, `packages/views/body/src/ground-season.ts`.
- Status: `handover/status/kept-results.md`, kept by the speed plan's thread.
