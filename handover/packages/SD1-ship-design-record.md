# SD1: one ship design record

Thread "Give ships one design record", 7 Dec 2026, on the coordinator's routing from the V3 importer thread. It closes
lock-in review gap "no record for a hand-built ship" (V3 import mapping, project files
`sse4/designs/SSE4-v3-import-mapping.md`, section 4 item 2) and finishes architecture review row 15 (SS1, SS2).

## What was wrong (main 7de1d87e)

- A craft said what it was in three unrelated ways: `construct.nav_ship` (a pack ship id), `construct.design` holding
  either the designer's drawing recipe or an inline build. None could hold a hand-built ship that is not a build, and
  none separated the design from what is aboard.
- Designs not placed on a craft lived in the browser's made-things store (kind `ships`), outside the kernel: not logged,
  never reaching players, unknown to `ship_sums`.

## What it does now

- **Record** `sse.ship.design/1` (`crates/sse-nav/src/design.rs`): `{format, id, name, class?, made, look?, model?}`.
  `made` is exactly one of `{build: sse.build/1}`, `{ship: <sse-nav Ship record>}` or `{of: <pack ship id>}`.
  Unknown keys are refused, never dropped quietly. Nothing rides beside the parts as notes (Alex 7 Dec 15:24, on V3
  ships: abstract them into the new design, ditch the detail that is not needed, make features like sensors real).
- **Aboard** (`Aboard`): crew, cargo, propellant and fuel shares, kept on the craft, never on the design.
- **Kept by the campaign** (`crates/sse-record/src/designs.rs`): one `ship.design` event at `u:<id>/design:<id>` in the universe chronicle (not the GM record, which a published or downloaded campaign drops),
  replaced by a later keep, ended by a withdrawal, read by date. Ops `keep_design` (GM shared write, in
  `SHARED_WRITE_OPS`; refused unless the design sums) and `designs` (read).
- **`ship_sums` reads a design**: `{design, at_s?, aboard?}` in place of `ship` or `build`; the answer adds `design`
  (id, name, class, look, model, what it is made from).
- **Screens**: a craft whose `construct.design` is `{design: <id>}` flies as that design with its own crew and
  propellant (Constructs). The Workshop's "Keep as a design" keeps the build in the campaign through `keep_design`; the
  made-things kind `ships` is gone (no saved data yet, so no carry-over).

## Goldens

- Core `tests/golden/contract.jsonl`: unchanged.
- `tests/golden/time.json`: only its `manifest` hash, because base-time's `campaign.record` process now declares the
  dated ops `keep_design`, `designs` and `ship_sums` (which takes a date with a design). The run itself is unchanged.
- Area `ship-sums`: six design cases (keep, list, sum with aboard, a pack ship that is not there refused, withdraw, gone).
- Reach ledger: `quiet designs`, `quiet keep_design` (record ops; the sum check answers only yes or no).
- Generated `Request.ts`, `Response.ts`, `ops.ts` follow the two new ops
  and the new `ship_sums` fields.

## Checks

- `crates/sse-record/src/designs_tests.rs` (2): kept, replaced, withdrawn, dated; must be JSON in a universe.
- `crates/sse-kernel/src/ship_sums_tests.rs` (3 new): a kept design flies with its craft's crew and propellant, is
  listed and withdrawn; a design from a build sums as the build, one from a pack ship as that ship; a design that does
  not sum, or carries notes, is refused. Seen red with the aboard state not applied.
- `packages/renderer/test/ship-design-record.test.ts`: the same through the session and the write door.

## Left

- **Sensors**: SSE4 has no sensor part or function; sensors on constructs is inside the player-roles design Alex is
  holding. V3 sensors are dropped and listed in the import report until then (raised with the coordinator).
- The Edit desk's "Keep with the ship" still carries an inline build on the craft; it can keep a design and point at it
  once the importer lands.
- Designs have no audience: a design is seen by whoever sees a craft built to it.
- Settings door PR 1031 moves `ShipParts` (read by `keep_design`'s sum check) onto the door.
