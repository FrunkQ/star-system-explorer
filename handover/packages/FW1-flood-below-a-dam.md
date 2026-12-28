# FW1: a storm over a dam, and Another Bug Hunt 0.2.0

Thread "Build the Another Bug Hunt pack", 26 Dec 2026. Alex, 20:36: "you need to have the excess dam spill threaten the
Greta Base which does get flooded as downstream and dam fails to hold water back in storm"; 20:38, a sketch of the layout
("riff as needed"). It stands on [DM1](DM1-dam-and-lake.md).

## The flood
- `read_dams` takes a `storm` (rain in mm a day, hours, woods, places) and answers `flood` for each dam: when the lake
  tops the wall, how much goes over and how deep, the flood's edges and level at cuts down the valley, what it does at each
  place named, and the same for the wall giving way. `crates/sse-surface/src/flood.rs`, `crates/sse-kernel/src/dams.rs`.
- Blocks: `sse.surface.dam_overflow` (Hulsing 1967's broad crest; Hack 1957's law for the land that drains in time),
  `sse.surface.dam_break` (Ritter 1892 at the gap; Hunt 1982's wave down the valley), `sse.surface.flood_speed` (ground
  and trunks share the slope's pull: Parker 1991, Nepf 2012). Fudges: `FW1-flood-ground`, `FW1-storm-land`,
  `FW1-dam-break`, `FW1-storm-asked`.
- On the ground: the rain falling there now decides it by itself. A press on the dam opens its label, where the game
  master may try any storm or have the wall give way, and reads what it does to each place built there. Players see the
  same water. `floodMesh` draws it: rivers' water and froth, down the wall and down the valley.
- A press on a dam from in front of it used to go through to the ground behind (the wall is thin): fixed.

## A set round a dam, for any pack
- A group's `dam` may ask for `freeboard_m` and a `basin` (the valley behind dug wider: a groundwork). A thing may stand
  `near: "dam"`, `"dam's far end"`, `"below the dam"` or `"flood plain"` (`flood_deep_m` under or over the storm's water),
  be turned (`faces_deg`) and be partly `buried`. The whole set is turned to follow its river, never mirrored.
- "Find a place" looks for woods within 55 km of a dam a storm can top.

## Hidden postcards
Alex, 20:52 and 20:57: "GM can still use them to show players vut playesr are niot aware it exists on teh store
description/views ... So maybe just a "hide from store"". `gm_only` on a postcard, a tick on its back. It stays on the game
master's wall and can be shown; it is left out of a pack's count, the store's pictures and the ground pictures that take
turns. Anyone who opens the pack's file can still read it.

## Shapes
- A part's solid may be `smooth` (`crates/sse-nav/src/part.rs`): lit as one curved skin, not flat faces.
- Heron Station again, and the ship in the hills (Alex, 20:53 to 21:01): parts drawn from outlines in the pack's own
  script. The ship's drives are set so that its worked-out mass, 60,000 t with fuel, leaves the ground at 2 g.

## Checks moved, on purpose
- `sse.surface.*` flood blocks are new rows in the base physics pack, the block contracts and `tests/golden/reach/G`.

- `tests/golden/areas/groundworks.jsonl` moved once, on purpose: a dam's river now says how much land it drains (`drains_m2`), which the storm needs. No other answer changed.

## Crags, and a ship design's paint on its postcard (Alex, 27 Dec 2026)

- "maybe put the alien ship amopng mountains or hilly peaks to disguide it": the ground round it has no peak within 16 km of the
  dam (1.1 to 3.1 km high, but one smooth valley). `peaks` on a set's thing (`settle-peaks.ts`) raises a broken ridge round
  three sides, spurs and lone tops, each a groundwork that only fills, `natural: ""`. The same place gives the same crags.
- "we lost our armour panel look and reentry soot": a design's paint is its `look`, beside its build. The Shipyard screen put
  it on (`dressed`), the postcard's camera (`photograph-build.ts`) did not. Now it does. A texture made in the Shipyard also
  threw the paint away; mended.
- Not done: a design standing on the ground that is not the lander is still drawn without its paint (`ground-built.ts`).

## Two checks that came and went (27 Dec 2026)

- The dam's press (`groundworks.e2e.mjs`) stood by the lander, which looks for fit ground beside a wall, so it could go over the edge
  or onto the lake. The lander now comes down on the wall. The Keep is pressed once the page has settled.
- A press on a dam's lake said "Natural ground" and the bed's height. It says the lake, its depth and whose dam.
- Putting the colony down writes some 25 to 50 times, and the ground view read everything round the site again for each, all in the
  kernel's one queue: the pad could take over a minute to show. `newestOnly` (ui-contract `newest.ts`) runs one read at a time
  and keeps only the newest ask.
