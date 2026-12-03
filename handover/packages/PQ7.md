# PQ7: lava plains follow the ground, and rough edges

Track PQ (picture quality of worlds), package 7 of `handover/status/picture-quality.md`. Asked by Alex: in the photo
match "splotches are far too uniform" (30 Nov 2026; again 1 Dec, "splotches are too even"). Mercury, Mars, Pluto and
the Moon showed round grey blobs where the real worlds have irregular plains. Built by the thread "Roughen splotches
to follow the ground"; the guide thread "Guide making worlds look real" judges it against `sse4/match/mercury-messenger`
and `sse4/match/earth-and-moon-galileo`.

## The cause

A lava plains unit was a disc: `impacts.rs` drew a centre and a radius, and every reader (crater burial, the atlas's
basalt and surface age, "why is this here") tested distance against the radius. So every mare was a round dark disc,
blurred at its rim by the bilinear face pictures.

## What changed

**Kernel (physics).** A plain now floods the ground (`impacts::flood_reach`):

- The lava's surface is a paraboloid from the vent, `level − 2 T x²` (x in unit radii, T the mean thickness, pack
  `plains_thickness_m` 1000 m: about 2 km at basin centres, Thomson et al. 2009, doi:10.1029/2009GL037600, and 33 to
  455 m at mare margins, Du et al. 2019, doi:10.1029/2018JE005872). On level ground that is the old disc exactly.
- The lava spreads over a polar grid round the vent, 48 bearings (`flood_rays`) by 16 steps a unit radius out to
  three radii, from cell to cell (outward and sideways to the next bearing) wherever the ground lies below that
  surface. So lava through a gap in a ridge fans out behind it. A bearing's reach is its farthest flooded cell, the
  edge placed where the ground crosses the surface just beyond. The ground is the atlas's own heights
  (`Atlas::flood_ground`) plus the listed craters already standing when it erupted, so lava ponds in old basins; it
  keeps only relief the grid resolves (two steps along a bearing, two bearings' spacing across them at that
  distance), so the edge depends on the plain's size, never on a tile's level, and the front between two bearings
  follows the ground as the bearings see it. Floods are done oldest first; each buries the small craters it covers
  before the next floods.
- The level is found so the flood covers the area the eruption budget gave the unit (π r²). Where overtopping a basin
  rim makes the area jump, the nearer side is taken and the unit's `radius_km` becomes the radius of a disc of the
  area it really covers (so area readers stay true).
- The outline is kept as `Plains.reach_km` (km per bearing), and `Plains::covers` is the one test every reader uses:
  crater burial, the atlas's basalt and age, `Features::explain`. Records from before PQ7 (no reach) stay discs.
- The plain's cause sentence now says the lava ponded in the low ground round its vent.

Measured on the fixture worlds (test `lava_plains_follow_the_ground`): the spread of reach over bearings, median per
world, was 0 for every disc and is now 0.31 on the Moon, 0.36 on Mercury and 0.31 on Mars.

**Spokes (guide's review, 1 Dec).** The first push followed each bearing alone from the vent, so a valley one or two
bearings wide sent a lone needle far past its neighbours (the asterisk on the Moon map). The cause was that lava could
not spread sideways behind a ridge it came through, and that the ground beyond a radius or so varied faster than the
bearings could see. Both are fixed at the cause (sideways spread, ground kept to what the grid resolves); no cap.

**Share of the surface under plains** (evenly spread points over the fixture worlds):

| World | Plains now | Measured | Source |
|---|---|---|---|
| Moon | 9.9% | about 17% (maria) | Head 1976, Reviews of Geophysics 14, 265 |
| Mercury | 8.2% | about 27% (smooth plains) | Denevi et al. 2013, JGR Planets 118, 891, doi:10.1002/jgre.20075 |
| Mars | 50.2% | no single figure checked | |

The test holds the Moon within a factor of two of 17%, absolutely. The shares are set by the eruption budget (pack
`plains_per_gyr`, a rule of thumb in the fudge register), not by PQ7, which keeps each unit's area: Mercury low and
Mars high are that budget's, left for its own package (melt production from the mantle, row in the register).

**Tone.** Each flooded sample carries its plain's own surface age (`surface_age_myr`) and its space-weathering
maturity (`maturity`), and the renderer blends fresh to mature by maturity (`ground-optics.ts`). But maturity
saturates within a few million years, and every plain here is billions of years old, so every plain is equally
mature and draws one tone. Real maria differ in tone mostly by composition (titanium), which the kernel does not give
a plain. Left: per-unit composition.

**Renderer (drawing).** `composeFaces` (the face pictures every True globe draws) used to blend the four nearest
samples, so every edge was a blur. Where a texel's four samples differ in kind (cover, or bare ground of a different
material) it now uses natural outlines' share-and-noise rule: crisp, noise-shaped edges, a sample's centre always
showing its own fact. How rough is one number per use, `ROUGHNESS` in `ui-contract/src/globe.ts` (coast 0.3, ice 0.3,
a change of bare ground such as a lava plain's edge 0.45; all under half a cell, so no fact moves). A plain's edge is always such a change (the atlas marks flooded samples basalt over the regolith or ice round them), so every plain's edge in every True globe gets the ground roughness; small floods, which the kernel's polar grid draws as smooth ovals, are broken up there, not on a kernel map.

Fudge rows: `docs/fudges/0140-surfaces-a-fudge-register/pq7-flood-paraboloid.md` (new) and the natural-outlines row
`0260-.../0440.md` (extended).

## Not done here

- The roughening's second, larger scale keyed to the feature's own size: the renderer does not know a feature's size
  per sample, and any wiggle larger than half a cell would move a fact. The kernel's outline now carries the large
  scale. Left for the guide to judge after a shoot.
- Flat lava surfaces: heights inside a plain are still the ground under it (the material, age and burial follow the
  flood; the elevation does not yet rise to the lava's level).
- The frames time-lapse (`frames.rs`) still floods level ground (discs): it reads only when and where plains erupted.
- Pluto and Io: Pluto's dark patches are not lava plains (PQ12 and the stains track); Io has no stagnant-lid plains.

## Goldens

Changed on purpose, all for the reason above: `tests/golden/surface-impacts.json`, `tests/golden/surface-cover.json`
and the core `tests/golden/contract.jsonl` (the surveyed worlds' plains, craters and tiles). Merged in the core lane
after PQ12 if PQ12 is ahead.

## Pictures

Not seen on screen: the cloud machine's software GPU draws True blank. The judging shot is Mercury and the Moon in
True next to `mercury-messenger` and `earth-and-moon-galileo`, taken on Alex's PC into
`sse4/handover-screens/PQ7-screens/`. Kernel maps of the flooded plains (equirectangular, plains dark over the flood
ground) for the Moon, Mercury and Mars fixtures are in the same folder.
