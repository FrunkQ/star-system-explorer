# IC4: the picture and the climate give a frost one colour

Built by the thread "Add fresh-eyes critics for visuals", 26 Dec 2026, after Alex asked whether Mars's ice cap was "a
bit too obvious".

## The cause

The climate's energy balance gives Mars's frost its measured albedo (`exchange.frost_albedo`: 0.45 for carbon dioxide,
0.43 for water). The picture did not read it: it painted the seasonal cap as clean ice (`cover.ice_albedo`, 0.60), and
ice that lasts the year brighter still (the drawing's own 0.86). The cap's size is about right for the date: on
26 Dec 2026 Mars is at about Ls 20, when the seasonal cap reaches about 60 to 62 N; the kernel's reaches about 65 N.

## What changed

- **One albedo for a frost** (`sse-surface/src/cover.rs`): `Layers.frost_albedo` and `lasting_albedo` are the climate's
  own for the gas that froze; a gas with none listed, sea ice and fallen snow keep `cover.ice_albedo`.
- **Whole ice at the kernel's albedo** (`ui-contract/src/globe.ts` `sampleColour`): ice that lasts the year, and sea ice,
  were drawn at a fixed 0.86 beside snow drawn at the kernel's number. All of it now follows the kernel, so sea ice on
  worlds like Earth is drawn at 0.60.
- **Dusty frost** (`dustyFrostAt`, `airDust`): the frost is darker than clean ice because it brings dust down with it, so
  where the kernel lays a dust stain from the air (PQ19) the frost is clean ice and that measured dust, mixed by area
  until it has the kernel's albedo.

## Tried and left out

Frost by the lean of the ground (slopes facing the pole keep it longer; equivalent slope sunlight, Lee 1964, Swift
1976). The physics worked and its tests passed, but Mars's northern plains are nearly flat at the tiles' spacing and the
edge looked the same from space. The patch is in project files, `sse4/wip/ic4-frost-on-slopes.patch`.

## Honest faults

The cap's edge is still a smooth oval. The real one is ragged by a degree or two, from ground that holds the summer's heat
unevenly; the climate has one thermal inertia for the whole world, so it cannot say so yet.

## Goldens

`tests/golden/surface-cover.json`: the `layers` hash of the two worlds, because the layers now carry the two frost albedos.
The core contract file and the area files do not move.

Mixing dust into the frost by area is a simplification (grains inside the ice darken it more than patches beside it);
only the hue rests on it, since the brightness is always the kernel's.
