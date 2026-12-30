# BM8: mines that grow with their base

Thread "Build a For All Mankind fan pack", 30 Dec 2026. Carries on from BM3 (`BM3-mines.md`).

## Asked for

Alex, 30 Dec 2026: "grow it as the base grows rather than that arbitrary time as we have no baseline - the bigger the base gets the
deeper the hole - simple logic"; "mining colonies will get them - maybe some others - science may mine - or the user asks for one"
(typos mended).

## What it does

- No years in it. A pit is the base's people times the rock each has dug (`dug.kg_each`, a ware's data in the base ships pack).
  At a mine that is the number BM3 had, so pits already made, Goldilocks' among them, stay the size they were.
- Who digs: mines and industry as before; a science base a small trial pit (ware `samples`, a fiftieth of a mine's); any other base on the
  ground when "Mine" is ticked in the maker (ware `rock`, a tenth). Unticked, none digs. In orbit and afloat nothing changes.
- A base that grows digs on. Rooms added, before it is put down or on its card afterwards, take its pit wider and deeper by the
  same share as its floor has grown, and heap its tip. `mine-growth.ts` has the rule; `keepGrown` in `put-base.ts` keeps it on a
  standing base: rooms, pit and tip are one change with one Undo, and its card says how deep the pit is now.
- Nothing falls in. The pit keeps clear of every room, every building near it (its own or not) and every road that passes. With no
  room to widen it goes down steeper, then stops and says so. The mine's own haul road is cut back to the new edge.
- Rooms taken away fill nothing in.
- Each record keeps `made_for`, so a base kept secret keeps its hole secret, as before.

A mine is laid with half as much ground again as it needs, and its haul road crosses that ground in one straight stretch.

## Traps

- A base's recipe carries `mined_m`, the rock per square metre of its rooms, set when it is put down. A base from before this is read from its
  pit and its rooms the first time it grows. The kernel's own reading of a recipe passes over the field.
- Any road that ends within the ground kept for a mine counts as the mine's own and gives way to it. The haul road is laid in two stretches, and
  the outer one first counted as passing traffic, which stopped every pit at one and a half times its size.

## Seen in True, and mended

Pictured on the PC with `scripts/trailer/grown-mine.mjs` (a mine for 30 on Mars, then 40 rooms more): the pit went from 58 m to 102 m deep. The new
rooms stood off to one side, and the bare trodden ground round a base was one disc about its middle, as wide as its farthest room. So it spread
over the pit and its tip: darker, and swept of rocks. `discsOver` (`ground-tracks.ts`) now covers the rooms with a few discs, one where they stand
together and up to eight where they are spread, for the trodden ground and for what plants and rocks keep off.

The same pictures showed the reactor's track running straight over the pit's edge. A way was looked for no more than 80 m to the side, so round a
mine it could find none and went straight. It now looks as far as whatever is in its way reaches (`base-ways.ts`). What is added in the Base yard,
and its new power, keep off the mine too (`offMine`): they did not know it was there.

The plan on a standing base's card now marks its pit and tip ("Show what stands apart" brings them all into view). A block held over either, or put on
it, is warned of and never refused; the maker and the Base yard say the same (`roomsOnDug`, `mineOf`).

## Checks

- `mine-growth.test.ts`: which rooms are over an edge, to 0.1 m. `base-maker.e2e.mjs`: the pit marked, the warning before and after the press.

- `base-maker.test.ts`: a way round a pit 280 m across. `mine-growth.test.ts`: pads and a reactor added by a mine. Each red without its mend.

- `mine-growth.test.ts`: with rooms put down past the mine, neither the pit nor the tip is trodden or cleared, and every room still has bare ground
  under it. Red with the one disc.

- `mine-growth.test.ts`, `base-digs.test.ts`: red with the limit on the rim taken out, and with the roads not cut back.
- `ship_sums_tests.rs`: twice the people, twice the rock; the two shares.
- `base-maker.e2e.mjs`: an outpost asked for a mine; a lab added on its card digs the pit on; players are told of neither; one Undo.

## Owed

- A base set to grow by date (its people as a history) does not dig by date: nothing in the app grows a base over time yet.
