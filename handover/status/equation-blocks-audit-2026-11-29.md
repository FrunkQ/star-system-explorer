# Audit: are equation blocks truly editable? (29 Nov 2026)

Thread "Check equation blocks are truly editable". Asked by Alex, 29 Nov 21:11 UTC: an equation block should be
editable, gaining and losing connection points as letters appear on each side; compiled for speed is fine, but
the point is that you can edit it (bring in another factor) and reuse it. Counted on main at 8d1fcc20 plus
PR 798 (white dwarfs). Counts are by script over ids; a few may be off by one or two.

## 1. The short answer

- **The block format is right.** An Equation (`crates/sse-formula/src/lib.rs`) is text plus a declared list of
  inputs and outputs. At load the kernel parses it once, checks units, refuses a letter the formula uses but
  does not declare and a declared input the formula does not use, and runs the worked examples. Ports come from
  that declaration, so editing the formula and its letters does change the block's connection points.
- **But nobody can edit one in the app.** The flow editor (`packages/views/flow-editor/src/FlowEditor.svelte`)
  edits a node's number settings only. The design promised "editing the text checks as you type"
  (`design/SSE4-equation-block-design.md` section 8): not built.
- **And an edit to a built-in formula reaches nothing yet.** The 222 base formulas are compiled into the kernel
  with `include_str!` (`crates/sse-atoms/src/formulas.rs`). A pack can change a block's settings
  (`provides.blocks`, ER2) but not its formula (ER3, not built; the store packs thread holds it).
- **Many blocks are shown but not run.** Of 238 physics blocks, about half are what the kernel actually runs.
  The rest are a displayed formula beside a Rust copy (held equal by a test, or not at all), library entries no
  kernel code uses, or Rust-only blocks.
- **Adding a factor would break the caller.** Kernel code calls a block with a fixed list of numbers in port
  order (`sse_physics::run(id, &[..])`, `crates/sse-physics/src/lib.rs:297`). A new letter fed by a Look up or
  a Model number works with no caller change; a new letter that needs a fact about this world (say, its
  metallicity) has nowhere to come from.
- **"Compile at load" is not built.** Running is a walk down the parsed steps. The design's fallback (a closure
  per formula, same bits) is still a plan (section 8B). Speed is one reason copies were written.

## 2. Counts by area (formula families, plus the Rust blocks of `packages/ND3b-rust-atoms.txt`)

"Runs" means kernel code runs the block (through `physics::run`, `physics::block`, a flow, or a helper that
does). "Copy" means the block exists as a formula but the kernel works the number out in its own Rust, and only
names the block for its references or "Why?". "Library only" means no kernel code uses it (a GM flow could).

| Area | Runs | Copy | Library only | Rust block |
|---|---|---|---|---|
| activity, convection | 3 | 13 | 3 | 0 |
| air, atmosphere | 2 | 6 | 1 | 0 |
| aurora, belts, field, shield, magnetic | 2 | 9 | 1 | 5 |
| composition, chem | 0 | 7 | 2 | 0 |
| dynamo | 0 | 6 | 0 | 0 |
| heat, melt, interior | 9 | 3 | 15 | 2 |
| light, gas, glow, shade, shadow | 30 | 5 | 0 | 2 |
| orbit, gravity, stability, coorbital, tides | 28 | 8 | 3 | 1 |
| star (and remnants, PR 798) | 3 | 5 (+5) | 0 | 3 |
| planet, shape, surface, ocean | 7 | 4 | 1 | 1 |
| nebula, nebular, outflow, feed | 13 | 1 | 4 | 1 |
| ship, range, fog, weather, climate | 21 | 0 | 7 | 0 |
| formation | 0 | 0 | 0 | 1 |
| **Total** | **118** | **67 (+5)** | **37** | **16** |

Biggest copy sites: `sse-field/src/lib.rs` (11), `sse-time/src/pair.rs` (9, the BX pair and nova blocks),
`sse-atoms/src/matter.rs` (7), `sse-activity` (13 across three files), `sse-light/src/air.rs` (5),
`sse-atoms/src/remnant.rs` (5, PR 798).

**Rust only, with no block at all.** This is the larger pool. As a rough measure, Rust outside the block crates
makes about 2,500 calls (a few in test code) to `exp`, `ln`, `pow`, `sqrt` and the like: `sse-cosmos` about 550,
`sse-surface` 290, `sse-weather` 240, `sse-formation` 220, `sse-nav` 210, `sse-kernel` 180, `sse-climate` 160,
`sse-time` 120, `sse-light`, `sse-life`, `sse-small` under 100 each. Some of it is heavy inner work the
design keeps in Rust on purpose (orbit stepping, surface tiles, the formation pipeline). Much of it is one-line
physics that nobody can see or edit.

## 3. Must be editable, or fine as fixed

Following Alex's note today that not everything needs to be editable and that lookup tables are easy to edit:

- **Must be editable (an Equation the kernel runs):** any one-formula physical relation with a citation:
  scale heights, Roche lobes, escape speed, Hill radii, fluxes, timescales, rates, the white dwarf blocks. This is
  where "bring in another factor" matters.
- **Fine as a table (data in a pack, cited, in the fudge register):** fits over ranges, published grids,
  opacities, mixing depths, class thresholds. Easy to edit, no formula needed.
- **Fine as fixed Rust:** numerical engines with no single formula: the n-body and Kepler solvers, the Mie
  series, surface tiles, the formation pipeline, root-finding loops. They should still take every physical
  number from a block, the sheet or settings, so their inputs are editable even if their method is not.

## 4. The same equation written more than once

- Eggleton's Roche lobe: the block `sse.orbit.roche_lobe` plus three Rust copies
  (`sse-atoms/src/binary.rs:10`, `sse-time/src/binary.rs:70`, `sse-formation/src/stars.rs:119`).
- Scale height: two blocks (`sse.air.scale_height`, H = kT/(mg); `sse.atmosphere.scale_height`,
  H = kT/(μ m_u g)) plus Rust in `sse-atoms/src/air.rs:39`, `sse-nav/src/entry.rs:259`,
  `sse-climate/src/conditions.rs:116`.
- Escape speed: the block `sse.planet.escape_velocity` plus `sse-codes/src/plan.rs:144` and `sse-nav`.
- Hill radius: the stability blocks plus `sse-nav/src/lib.rs:591` and `sse-formation/src/violent.rs:701`.
- The cycle-period pair `sse.activity.cycle_period_active` and `_inactive`: one formula with two settings, so one
  block would do.
- Every one of the 72 copies in section 2 is a second writing by definition.

## 5. What it would take: every block runs from its editable equation, fast, no private copies

1. **ER3: built-in formulas load from the stack**, so a pack (or the campaign's own pack) can replace one.
   Already planned; the store packs thread holds it.
2. **Callers pass named facts, not positions.** `physics::run` takes the world's facts by kind
   (`atmosphere.surface_pressure`, `star.metallicity`), and the block takes what its letters name. A new letter
   naming a fact the caller has gets wired with no code change; one it lacks is refused in words ("this block now
   needs the star's metallicity, which nothing here provides").
3. **Built 29 Nov (BC2, `packages/BC2-compile-at-load.md`): compile at load** (design 8B fallback): each formula becomes a closure, same order and `sse_core::math`
   calls, same bits. This removes speed as a reason for copies. Benchmark before and after per family.
4. **Convert the 72 copies** to calls through the door, area by area as each thread is in its code (the same
   "as touched" rule as the side-door ledger).
5. **Built 29 Nov (BC1, `packages/BC1-block-copies.md`): a copies ledger that only shrinks**, like `packages/ER-side-doors.txt`: a script lists every block id that
   non-test Rust names without running it, plus every `*_match_their_sums`-style test; the check fails if the
   list grows. A new block comes with no Rust twin from day one.
6. **The in-app Equation editor** (design section 8): edit the text, new letters appear as new ports asking for
   kind, unit and source, removed letters drop their ports, the check runs as you type, and the edit goes
   through a change request into the campaign pack.
7. **The missing language pieces** that keep 16 blocks in Rust and stop the white dwarf chain (section 6):
   tables as data with interpolation, a solve-by-halving block, a bounded sum or series, `acos`, an answer of
   "unbounded".
8. **Rust-only physics:** for each area, a list of its one-line relations to move into blocks (must be
   editable) and its engines to leave (fine as fixed), owned by that area's thread.

## 6. Worked example: the white dwarf chain (PR 798), and what Orac would need

Alex, 29 Nov 21:14: once the white dwarf work can be done entirely in blocks, remove it and let Orac be seen to
rebuild it from the papers. Today's chain is `sse-time/src/white_dwarf.rs` (491 lines) with five formula blocks
whose Rust copies (`sse-atoms/src/remnant.rs`) are what actually runs.

| Step in PR 798 | Can standard blocks do it today? | General feature needed |
|---|---|---|
| The star's own lineage: mass, when it became a white dwarf, its cooling temperature at each age | No. Read from the time engine in Rust | A "star's history at a date" block: any fact the time engine knows, as a wire |
| The late thermal pulse, drawn from the seed (stream `time.wd.last_pulse.v1`, by address) | No. The dice block draws from the GM's table secret, never the universe seed | A "nature's draw" block: universe seed, address and a named stream, deterministic |
| Hydrogen layer, debris supply, settled trace, carbon dredge, photosphere | Yes, as Equations (they exist) | None, beyond running them instead of their copies |
| Mixing depth, opacity, mixed mass and sinking time, read by temperature and gas | No. `logic.lookup` matches exact keys only | A cited table block with interpolation, chosen by a key (gas) |
| Hydrogen or helium on top | Partly: `if then else` gives a number; choosing which table to read is awkward | Select over tables or a category wire |
| Rubble per element, from CI chondrite shares, summed | Probably, with list wires, Look up by `what` and `logic.sum`; untested | A worked example and a test that it works |
| "Once mixed stays mixed" as the star cools | Yes, only because the table is written to rise monotonically | A general "carried over time" block if other cases need it |
| The class (DA, DB, DQ, DZ, extra letters, temperature index) | Mostly, through the class atlas Orac already writes (Traveller codes use it) | Class bands on numeric facts with modifier letters; check it covers the Z suffix |
| One answer per age (1 to 64 ages) | Yes, as list inputs | None |
| Shown to the app (`read_white_dwarf` op) | No. A bespoke kernel op; `derive` runs a named flow but nothing shows its answers on a star | A flow attached to a kind of object whose outputs become that object's facts (per-record hooks, ER3) |

Whether it is a fair demonstration: yes, provided the general blocks above are built and used somewhere else
first (the table block by another area, the nature's draw by another seeded choice), so nothing white-dwarf
shaped is left in the kernel. The tables themselves are figures from the papers, so Orac would have to read them
from the papers too; that is the honest test.

## 7. Where the code falls short of the accepted designs

- Equation block design section 8: in-app text editing with checks as you type. **Not built.**
- Section 8A (ND3b): blocks move from Rust into Equations "behind a test that every result is unchanged". The
  block library moved (16 left on a shrinking list), but kernel code went on calling Rust copies of moved
  blocks, and new work (BX1, BX3, BX4, MP6, MF2, B3a) adds copies. Nothing counts or limits them.
- Section 8B: compile at load if walking is too slow. **Not built; no timing check found per family.**
- Edits-reach design: an edit to a block applies everywhere it runs (ruling 4). True for settings of the 118
  blocks that run; false for formulas (ER3) and for all 72 copies, whose edits reach nothing.
- New-physics demo (B3 builds facts, Orac builds the colour): holds, but the facts themselves are not yet
  rebuildable by Orac (section 6).

## 8. Questions for Alex: all answered yes, 29 Nov

Alex, 21:29 UTC: "i agree with your logic chain. Some will be inputs and outputs to core SSE4, effectively acting as
an API." So a fixed engine keeps a named boundary of facts in and out that blocks plug into. Ruling in
`decisions/0020-rulings-during-the-build/2026-11-29-equation-blocks.md`. Question 2 goes with ER3 (thread "Build store
packs in the app"); 1 and 3 are built by this thread; 4 and 5 are standing rules for the areas.


1. Should a new block ever ship with a Rust copy? Recommended: no; a shrink-only copies ledger in
   `scripts/check.sh` from now, the 72 copies moved as each area is touched.
2. Callers pass named facts instead of positions, so an added letter wires itself? Recommended: yes, as part of
   ER3, since both change how blocks are called.
3. Build compile at load before converting copies? Recommended: yes, small and kernel-only, so speed is never
   the reason for a copy.
4. The white dwarf demo: build the general pieces of section 6 first, then remove the chain for Orac?
   Recommended: yes, after ER3 and the table block, and only once each general piece has a second user.
5. Rust-only physics: each area lists its relations as "must be editable", "table" or "fixed engine"?
   Recommended: yes, as touched, not a sweep.
