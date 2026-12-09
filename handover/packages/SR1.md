# SR1: weather, system reads, rings, fields and the feature chart, faster with the same answers

Track KR (speed). From the speed audit of 6 Dec 2026 (`handover/status/slow-work-audit-2026-12-06.md`, brought in with
this package), items 1, 2, 11 and 13. Built 6 Dec 2026 by the thread "Speed up weather and system reads". Rule for the
package: no answer changes; every keep goes through the kept-results store (`sse-kept`) or `sse_physics::memo`; no
private caches.

## What changed

- **Weather (item 1).** The weather rule block (settings and colour table) is built once per physics with
  `sse_physics::memo` (`weather::kept_rule_block`), not rebuilt from pack JSON on every ask. `rules::Prepared` now
  prepares the aerosol and giant inputs once per ask (lazily, `OnceCell`), not once per cell. `body_conditions` reads
  the moons' pulls (`ice_ages::moon_pulls`) without working out the secular orbit track it then threw away. The giant
  colour `Book` keeps each haze's optics and its depth rule once per kind and size, looks a sheet's index table up once
  per kind, and keeps each distinct column's colour by its exact layers (same bits in, same colour out). The column
  painter looks its two blocks (`add_layer`, `slab`) up once, not per call.
- **System read (item 2).** `resolved_system` leaves each surface's `core.steps` (the heat history, 93% of the bytes)
  out unless asked with `core_steps: true`. Only BodyHeat reads it, and it reads it through its own op. The contract
  line for the one `resolved_system` case is re-blessed: it is byte-identical to the old line with `core.steps` removed
  (14.6 MB down to 194 kB).
  - `protocol::Request::ResolvedSystem` gains `core_steps: Option<bool>` (serde default, optional in TS). `TileAsk`
    gains `core_steps: bool`. Both are built in a few places only (reference.rs, the arm in lib.rs).
  - Read-only asks voiding the keeps (`READ_ONLY_OPS` in `session.ts`) is left to the op-table package, which replaces
    that list with the generated `readsOnly()`.
- **Rings and fields (item 13).** Ring structure is a store stage (`small.ring_structure`, record holds the facts and
  the settings, never an address). The Sol field set is a stage (`field.solar_system`) and system field reads go
  through the kept `field.read` stage.
- **Feature chart (item 11).** Before reading the land under a candidate cell, the stamp walk tests the draw against
  an upper bound of the cell's chance (`landforms::most_expected`, `Run::most_here`). A draw above the bound can never
  make a stamp, so the cell is skipped. The bound is the sum over classes of each row's most expected count, before
  boosts, taken only where the bound is known (an unbounded field or a non-positive reference gives infinity and the
  full path runs). The draw is the same draw the full path takes, so every kept stamp is unchanged.

## Times (same machine, cloud 4-core, replay of the 1,191-ask tour in `sse4/perf-probe/2026-12-06/`)

Before is main with KR2a; after is this package.

| | Before | After |
|---|---|---|
| Whole tour | 182 s | 121 s |
| Weather | 77.3 s | 22.0 s |
| resolved_system | 23.6 s, 338 MB | 22.0 s, 192 MB |
| One plain Sol read | about 145 ms | about 75 ms |
| Rings | 3.1 s | 0.81 s |
| Fields | 2.0 s | 0.13 s |
| Feature chart, 500 km scan, native release | Mars 2.43 s, Earth 2.93 s | Mars 1.05 s, Earth 1.66 s |

About 86% of candidate cells are now turned away by the draw test. The rest of the chart's time is the cell walk and
the survivors, so the gain is about two times, not the 20 to 50 the audit guessed.

## Proof that no answer moved

- Replay of all 1,191 asks on the before and after wasm, each answer hashed: all 1,190 hashed answers are identical
  once `core.steps` is removed from the before side (the other one is a timing ask).
- Goldens: one core line moved (`tests/golden/contract.jsonl`, the `resolved_system` case), for the reason above and
  nothing else. No area golden moved.
- New tests: `a_system_read_leaves_the_core_steps_out_unless_asked` (tides_tests.rs) and
  `testing_the_draw_first_keeps_the_same_stamps` (stamps_tests.rs: Mars, Earth and Io, every cell the early test
  decided equals the full walk's, stamps and tile hash equal). The stamp test was seen red with the bound halved.
- `handover/packages/ER-side-doors.txt` shrinks by the weather settings site that went.

## Left for others

- The weather op ignores the stack in force (settings-door proposal).
- Jupiter patch asks still take about 200 ms each: the block interpreter (audit item 9).
- Airless worlds return zero weather cells; `top_rgb` is missing from the packed channels; belt power is worked out
  twice.
- The screen's first ground half still re-reads the system (now the lean read).
