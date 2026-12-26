# DM1: a dam and the lake behind it

Thread "Build the Another Bug Hunt pack", 26 Dec 2026. Alex, 25 and 26 Dec: "the river and dam was planned", "the river
will need to flow downhill for the dam"; on a card 13:31 UTC: "Carve real valleys, then a 60 m dam". It stands on
[RV1](RV1-river-valleys.md) (valleys deep enough to dam) and [DG1](DG1-dig-and-add.md) (the record it is kept in).

## What it does
- **The tool.** "Dam", beside dig and fill, for the game master: press a river, and the shortest wall across its valley
  is drawn with its lake. The height is counted from the river, wherever on the valley's side the press fell. It says
  how deep and long the lake is and how long the river would take to fill it. Kept or undone like any other work.
- **The lake.** Never kept: the kernel works it out from the ground (`read_dams`, `crates/sse-kernel/src/dams.rs`,
  `crates/sse-surface/src/dam.rs`). The ground behind the wall is flooded lowest first, so a gap in the hills lets it out
  before the wall's top does. Any liquid a river carries.
- **Finding places.** Asked with no wall, `read_dams` searches a world's river valleys for those that hold one.
- **The numbers.** Block `sse.surface.dam_lake`: filling time, pressure at the foot, push on each metre of the wall, and
  the power of the falling river (OpenStax University Physics, 14.1).
- **The record.** A dam is a groundwork with `freeboard_m`: a line filled to a level. `kind` (any groundwork) says what
  it is for, such as "spoil tip"; players are not told the kind of a work passed off as natural.
- **The picture.** `packages/renderer/src/ground-dam.ts`: a bowed concrete wall with a walkway to walk on, parapets, lamps
  and openings; players see the game master's lake. How the wall looks is ours: fudges `DM1-dam-wall`, `DM1-full-lake`.

## Found on the way
- A river's valley beside a natural lake was painted as that lake's bed (RV1): `lake_levels` now gives a river's cell
  only the lake it runs into.
- The ground on screen is the quick survey's, whose rivers lie elsewhere from the full one's: `readDams` asks the quick one.
- Every river's water was invisible in True and Wireframe: its ribbon faced the ground (`ground-rivers.ts`). Fixed.
- Right after a landing the kernel's one queue is still reading the ground's plants (`read_ground_character`, 3 s on a
  bare peak, 15 s in a warm valley on the test machine), so the tool's 0.3 s answer waits behind it.

## Saved answers moved, on purpose
- `surface-cover.json` and `areas/landforms.jsonl`: Earth's cover beside its lakes (the first point above).
- `areas/groundworks.jsonl`: the dam's records and `read_dams` are new. `block-contracts.txt`: the new block.
- `time.json`: the time pack lists the three new operations (`set_groundwork`, `groundworks_on`, `read_dams`), so the
  pack `manifest` line is another; the run digest is the same.

## Checked
`tests/ui/groundworks.e2e.mjs` builds a 60 m dam in a valley the kernel finds on Earth, comes down on its walkway and
presses it. Pictures: project files `sse4/handover-screens/DM1-screens/` (Samsa VI, in True).

## Not done
- The lake is always full. Rain, drying and seepage are left out, and the river below is unchanged.
- Setting down on the lake is not judged as setting down on liquid.
- Drawn where you walk and land, not on the globe or the map.
- Nothing checks that the wall would hold.
- True on a real graphics card has not been looked at.
