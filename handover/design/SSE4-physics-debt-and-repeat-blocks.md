# Physics still written in code, and blocks that run over a map

15 Dec 2026, thread "Move hard-coded physics into editable blocks". **ACCEPTED** by Alex, 15 Dec 2026 23:18 UTC:
"Yes to all five recs" (section 6). Build state: `handover/status/physics-debt.md`.
Swept on main at `c3a035d3`. Compared with the 7 Dec sweep at `862b0d7b`
(project file `sse4/audits/block-editing-reads/hard-coded-physics.md`, which has the file and line of every
older item; this note adds what changed and the new items). How the counts were made is in section 6.

## 0. The short answer

- **We have slipped since 7 Dec.** In 8 days the kernel gained about 59 new Rust functions doing physics maths
  outside any block. Only 15 new formula blocks were added in the same time (342 to 357). Rust maths calls outside blocks went up
  from 3,113 to 3,248. In the TypeScript, `Math.*` calls went up from 2,070 to 2,409, though most of those are drawing.
- **Some debt was paid.** Ledgered block copies fell from 94 to 88. Settings read past the stack fell from 43 to 23 (the
  settings door). Light worked out outside the light door fell from 12 to 10. A world's temperature is now one block, run
  everywhere (BE6a, PR 1100). But the other eight headline relations (BE6b to BE6i) were put on hold on 10 Dec and never restarted.
- **Why it keeps happening.** A block holds one formula and cannot loop. It cannot sweep a map, march along a path, settle
  to a steady state or add up a basin. So every builder whose law sits inside a loop writes the law in Rust and puts its
  numbers in a pack. Nothing in `check.sh` stops a new Rust law. The copies ledger only catches a law that
  already has a block.
- **The fix is one mechanism (section 3), plus one gate (section 4)**, then paying the debt area by area (section 5).

## 1. The list by area

Key: **Block** = runs through the physics door, so an edit reaches it. **Numbers only** = the law is Rust, but its
numbers are pack settings, so a GM can change the numbers but not the law. **Hard-coded** = the law and its numbers
are both typed in Rust. The counts are functions, from a text scan, and they show size rather than being exact.
"Plumbing" (geometry, grids, noise, solvers) is a fair part of "hard-coded" and should stay Rust.

| Area (crate) | Blocks run | Copies on ledger | Numbers only | Hard-coded | What matters most | Fix size |
|---|---|---|---|---|---|---|
| Climate (`sse-climate`) | 4 | 0 | 24 | 17 (+24 plumbing) | **New since 7 Dec (OC1, W10, PU1):** sea drag by Charnock, with its settle loop (`ocean.rs:142`), Munk boundary weight (`ocean.rs:520`), shelf swing by North and Coakley (`ocean.rs:533`), the ice-edge tanh (`ebm.rs:180`), the 10 m wind and drag balance (`wind.rs:50,121`), the gyre layout (`ocean.rs:196`). **Older:** scale height, emission temperature, `cp = 3.5R/M`, the strengths laws, degree days. **East-west, not merged yet:** sea temperature field, rain carried downwind, overturning sink | **L**: needs the repeat box |
| Surface and ground (`sse-surface`) | 37 | 13 | 31 | 83 (+78 plumbing) | **New (L5, GU13, L7):** McGetchin ejecta `0.14 R^0.74` typed (`rays.rs:74-90`), ray and streak reach, vent power law and patera size (`vents.rs:311`), solids shapes (`solids.rs:271`), cave passage numbers (`caves.rs:691,853`). **Older:** locking time, Peale-Cassen tidal heating, ice shell, iron melting (Anzellini), Pike's craters, Stein and Stein sea floor, rock elastic numbers, stain rates, Parker rivers | **L** (biggest by count) |
| Cosmos (`sse-cosmos`) | 6 | 0 | 24 | 79 (+52) | **New (GP1):** star pair draws, with typed cut-offs 0.95, 0.9, 0.99 (`pairs.rs:259,334`). **Older:** Madau-Dickinson, Sheth-Tormen, Fakhouri, Dutton-Macciò, Di Cintio, Eisenstein-Hu, star lifetime, `T = T_sun (L/R^2)^0.25` | **L**: mostly fits that become tables and blocks |
| Formation (`sse-formation`) | 9 | 0 | 2 | 56 (+19) | Hurley and Tout coefficients (about 500 numbers), Zeng radius (a second writing), Lopez-Fortney envelope, XUV history, pebble isolation, KH time, 20 violent-phase constants, Roche lobe | **L** |
| Weather (`sse-weather`) | 15 | 0 | 12 | 62 (+35) | Equilibrium temperature again (`colourants.rs`), plume heights, giant vortex contact and merge (new), storm eye shape | **M** |
| Stars in time, pairs (`sse-time`) | 20 | 9 | 4 | 22 (+25) | **New (GP4-6):** Roche shape (`flow.rs:154`), envelope fill after transfer (`pair.rs:700`). **Older:** Roche lobe again, GR precession, core mass-luminosity, nine pair and nova copies | **M** |
| Kernel glue (`sse-kernel`) | 35 | 2 | 16 | 31 (+30) | Sea ripple laws, escape speed again, inverse temperature (`ops/systems.rs`), Sun age default, inertia copies | **S-M** |
| Flight (`sse-nav`) | 29 | 0 | 12 | 25 (+28) | Scale height and escape speed again, Hill radius again, tank shape factor, descent shares | **M** (the entry march needs the repeat box) |
| Rust behind blocks (`sse-atoms`) | n/a | 27 | 1 | 26 (+44) | The 27 Rust twins of formula blocks; 18 Rust-only blocks | **M**, mechanical |
| Star activity (`sse-activity`) | 7 | 18 | 4 | 7 | Granules, turnover, cycle, flares, corona, spots: almost all are copies, the worst ratio | **S**, mechanical |
| Magnetic fields (`sse-field`) | 18 | 10 | 2 | 4 | Shield family, magnetopause, cyclotron, radio power: copies | **S**, mechanical |
| Light (`sse-light`) | 44 | 6 | 2 | 10 | Five air copies (Rayleigh and the rest), disc temperature, a new giant column mix | **S** |
| Life (`sse-life`) | 18 | 0 | 9 | 13 | Bolton saturation (a second curve), Petela | **S** |
| Small bodies (`sse-small`) | 8 | 1 | 10 | 14 | Body temperature twice, Hertz-Knudsen, spin barrier, Hapke (also in TS) | **S** |
| Nebulae, remnants (`sse-nebula`) | 11 | 0 | 1 | 7 | White dwarf radius with 1.44 and the Sun's radius typed | **S** |
| Substances (`sse-reference`) | 0 | 0 | 2 | 5 (+9) | **New (PU1):** phase lines read between table points (a table read, fine), boiling on a world | **S** |
| Others (`sky`, `survey`, `place`, `resolve`, `sense`, `codes`, `gravity`, `hazard`) | 21 | 2 | 5 | 26 | AB brightness, survey limits, placement fits; hazard is the model to copy | **S** each |
| **Screen side (TypeScript)** | n/a | n/a | n/a | about 15 laws | Galaxy light (Kennicutt and 14 more numbers), limb darkening, heat shield and bow shock, starlight `L/4πd²` written 3 times, Kepler solved 3 times, Hapke | **M**: baked tables (ER11b) |

The things a physicist will try first, and their state today:
1. A world's temperature: **block** (BE6a).
2. Greenhouse, scale height, star brightness from mass, planet radius from mass, tides, escape, Roche and Hill, habitable
   zone (BE6b to BE6i): **still Rust**, with 2 to 5 writings each.
3. Sea ice, sea drag, winds, currents: **numbers only**, with the law in Rust.
4. Formation and star evolution: **hard-coded**.

## 2. What "can't loop" means, from the code

Every loop in the kernel that carries physics is one of five shapes:

| Shape | Examples |
|---|---|
| **Each cell**: the same law at every place, no neighbours | sea ice share per band, sea drag per band, ray cover per crater, gusts per band |
| **Settle**: repeat until nothing changes, reading the neighbours' last values | sea temperature field (Gauss-Seidel), the energy balance solve, Charnock's roughness loop, the Maclaurin figure |
| **March**: carry a state step by step along an order | rain carried downwind, entry and descent, light down a column, a core cooling through time, reservoirs stepping |
| **Gather**: add up, average, or find the first or largest over a set | gyre and overturning bookkeeping, the overturning sink band, a basin's width |
| **Draw**: a seeded uniform number turned into a value by a law | vent powers and lives, star pair periods and mass ratios, crater sizes |

The formula language already has half of "each cell": a list input runs a formula once per entry. What it lacks is
neighbours, a carried state, a stopping rule, gathers and seeded draws.

## 3. Proposal: one mechanism, the repeat box

A **box** already exists: a small flow of blocks with its own ports, which looks like one block from outside
(`crates/sse-flow/src/boxes.rs`). A **repeat box** is a box with one more line saying what it repeats over. The
physics stays in the blocks inside. The loop is shared plumbing, written once in Rust.

```json
{ "box": "sse.ocean.sea_field", "repeat": {
    "over": "cells", "grid": "climate.map",
    "until": { "settled": "t_sea", "within_k": 0.01, "most_rounds": 200 } },
  "ports": {
    "t_sea":   { "feed": "neighbours", "weights": "upstream" },
    "t_air":   { "feed": "each" },
    "lambda":  { "feed": "whole" },
    "inflow":  { "feed": "carried" },
    "basin_t": { "feed": "gather", "op": "mean", "of": "t_sea", "where": "same_basin" } } }
```

- **`over`** is `cells` of a named grid (bands, the map, tiles, a list) or `steps` of a march in a named order
  (downwind, down a column, through time). `until` turns it into a settle. A draw is a repeat over draws.
- **Each port is fed in one of five ways**: `each` (this place's value), `whole` (one value for all), `carried` (what the
  previous step gave out), `neighbours` (the last round's values next door, weighted by a named rule), and `gather`
  (sum, mean, min, max or first-where over a set). A draw adds one feed, `seed`, so the plumbing hands out the
  uniform numbers and the law turns them into a value.
- **What stays Rust, as plumbing:** grids and their neighbours, march orders (upstream and downwind orders), the
  stopping rule, gathers, seed handling, and the fixed visiting order that keeps runs deterministic. None of it is
  physics, and all of it is written once. N-body, Kepler, HEALPix, noise and geometry stay Rust too.
- **Editing:** a GM changes the law inside (the drag law, the ice edge, the rain lost on a climb) in the editor as
  today, and it reaches every cell. The loop's shape (grid, order, tolerance) is a setting of the repeat box.
- **Speed (measured today, release build):** one temperature law costs 38 ns as Rust, 142 ns as a held block, and
  204 ns through the door by name. The overhead is the per-call checks, a fresh list for every answer, and looking up
  constants. The repeat box compiles its inside once per physics (`memo`), and runs it over the whole grid with no
  allocation (the list path the formula language already has). The target is within 2 times hand-written Rust for a
  loop. On a 16,000-cell map settling in 50 rounds, that is about 0.1 s at today's cost and about 0.05 s at target.
  This is a soft target. It never gates CI.

What it is not: a general programming language. There is no user-written loop, no recursion, and no reading of
arbitrary cells. Five feeds and a few named grids and orders cover every loop listed in section 2.

## 4. Stop the slipping: one shrink-only gate

A new ledger, `handover/packages/rust-laws.txt`, works like the block-copies ledger. It lists every non-test Rust
function that does physics maths and runs no block, about 1,080 today. `check.sh` and CI fail when a new one appears.
A builder can do one of two things: write the law as a block, or mark the function `// plumbing: <why>` (geometry,
grids, noise, solvers), which a reviewer can see. The list may only shrink. This is a new CI check, so it is Alex's call.

## 5. Recommended order (few PRs)

| # | Package | Size | Golden lane |
|---|---|---|---|
| RB0 | The gate (section 4) and a fast held-law handle with no allocation | S | none |
| RB1 | The repeat box: five feeds, the climate grid and band grid, upstream and downwind orders, settle; tests that show it matches a hand-written loop bit for bit | M-L | none |
| RB2 | **Climate first**, after the east-west PR merges: sea temperature field, rain downwind, gyre and overturning bookkeeping, Charnock, ice edge, 10 m wind, shelf swing | M | core slot |
| RB3 | Headline relations BE6b to BE6i (greenhouse, scale height, star brightness, radius, tides, escape, Roche and Hill, habitable zone): one writing each | M | core slot |
| RB4 | The 88 ledgered copies (activity, field, air, pairs, atoms): run the block, delete the Rust | M, mechanical | area |
| RB5 | The slips since 7 Dec: rays, vents, streaks, solids, pairs draws, giant vortices | M | area |
| RB6+ | The big engines, one area at a time: formation (Hurley coefficients into a pack table), cosmos fits, surface, weather, flight's entry march, then the TypeScript laws onto baked tables | L each | per area |

## 6. Questions for Alex

1. Build the repeat box as the one mechanism for loops over maps, paths and time (section 3)? **Recommended yes.**
2. Add the shrink-only "Rust laws" gate to `check.sh` and CI (section 4)? **Recommended yes.** It is the only thing that
   stops a builder's next good idea from adding to the debt.
3. Keep geometry, grids, noise, n-body, Kepler and solver plumbing as Rust, marked `plumbing`? **Recommended yes.**
4. Take the order in section 5, with climate first once east-west merges? **Recommended yes.**
5. Accept loops that run up to about 2 times slower than hand-written Rust, as a soft target that never gates CI?
   **Recommended yes.**

## 7. How the counts were made

Scripts in this thread's scratch folder reuse `scripts/audit-block-copies.py`'s test filter and runner pattern. That
gives maths calls (`m::exp`, `ln`, `pow`, `sqrt`, `sin` and the rest) per crate, and the functions with such a call
and no block run. On `862b0d7b` they give 3,113 calls and 1,048 functions, which matches the 7 Dec sweep (3,113 and
1,039). On `c3a035d3` they give 3,248 and 1,081. "Hard-coded" means the function body holds a non-trivial float literal
or a file `const f64`. "Numbers only" means it reads a settings struct. "Plumbing" means neither. All three are rough.
The repo's own ledgers today: copies 88 pairs and 64 blocks; side doors: settings 23 in 19 files, sheet 247 in 75 files;
light door 10 sites in 7 files. Speed was measured with a scratch release test on `sse.climate.equilibrium_temperature`,
2 million calls, which was not committed.
