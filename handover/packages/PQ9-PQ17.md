# PQ9 and PQ17: rays of young craters, and lakes that fill their basins

Track PQ (picture quality of worlds). Package L5 of the 6 Dec 2026 photoreal check ("rocky faces, one batch"),
asked by Alex on 6 Dec ("Fill in the spots") through the coordinator. Built by the thread "Draw rays, caps and marks
on rocky worlds". This PR carries the two parts whose cause was in reach; the other three are diagnosed below.

## Where it started (main e1517770, Sol, level-1 tiles, all 24)

| World | What the kernel gave |
|---|---|
| Moon | maturity mean 252 of 255; 2.3% of samples fresher than 200 (only crater bowls and their continuous ejecta to 2.2 radii) |
| Mercury | mean 253; 1.3% fresher than 200 |
| Earth | lakes painted over a whole coarse wear cell: water standing up to 2,314 m above the lake's own level (the gate below) |

## PQ9: rays (SW1 part 2)

New `crates/sse-surface/src/rays.rs`. Past a crater's continuous ejecta its ejecta fly on in rays:

- How much lands falls with distance as ejecta thickness does (McGetchin, Settle and Head 1973:
  T = 0.14 R^0.74 (r/R)^-3 m), concentrated into the rays' share of the bearings.
- Where it lands thicker than the soil the eye sees mixes, the ray's soil shows; thinner, it is gardened in: the
  share showing is 1 − e^(−T/(φδ)).
- Rays are Gaussians in bearing whose total takes φ of the circle; 6 to 18 per crater, drawn from the crater's id.
- The ray soil matures with the crater's age (SW1's own rate), so rays fade by themselves. A crater counts only
  while its soil still reflects at least 2% more than mature ground at 550 nm, and only where the ground weathers
  at all (no air), so the process runs where the physical state makes it matter.
- In the tile (`atlas.rs`), bare non-ice ground mixes each ray's factors by area, oldest crater first; the
  maturity channel is the mix's at 550 nm (ln f / ln k), and `albedo` and `colour` carry the mix. The renderer's
  seam (fresh × factor^maturity) is unchanged.
- Rays are gathered per tile from the listed craters whatever the level's smallest crater (a ray system is tens of
  crater radii across), culled to those that reach the tile and by block (`near_blocks`, as craters are).

Result (all 24 level-1 tiles): Moon fresh share 2.3% to 14%, mean albedo 0.128 to 0.134; Mercury 1.3% to 11%. Seen
on the kernel's own albedo and maturity maps: rays cross highlands and maria, fade with age, gaps between arms.
Tycho-sized rays reach about 39 rim radii (traced: about 35).

Cost: the first cut added half again to an airless tile build (Moon and Mercury, 48 tiles: 12.3 s to 18.1 s). Exact
shortcuts (cosine tests before any arc cosine, the nearest arm found before one exponential, the thickness law with
its rim value kept) brought it to 13.3 s, about 8% more, with the same numbers.

Stand-ins (fudge register): `pq9-ray-share` (φ = 0.3), `pq9-ray-depth` (δ = 1 m), `pq9-ray-count` (6 to 18).

Not done: rays on icy worlds (Ganymede's and Callisto's bright rays are fresh ice through the PQ10a top layer, a
different path); the small keyed craters below the listed size throw no rays; rays carry the target's own soil
(highland rays over maria are not brighter for being highland).

## PQ17: lakes fill their basin

The wear (`wear.rs`) now keeps each cell's filled spill level (`level_m`). The atlas keeps, per plate cell, the
level of the lake in it or beside it (its four neighbours; `lake_levels`), and water lies only where the fine
ground is below it (`ground_base` takes the sample's height). So a shore follows the ground's contour; nothing is
painted over a whole cell. The wear fills basins nearly to the brim with sediment, so within a lake cell the coarse
ground is close to the level and the shore's shape comes from the fine relief, as it should.

## Gates (each seen red without its fix)

- `sol_tests::airless_ground_weathers_with_exposure_age`: more than 6% of the Moon's samples fresher than 200.
  13.2% with rays; 0.5% with rays switched off (red).
- `wear_tests::lakes_fill_their_basins_to_their_level`: every inland water sample lies below a lake level, and a
  lake cell's higher ground stays dry. With the old cell-wide rule: water at 2,314 m over a lake at 857 m (red).
- `rays::tests` (reach and fall-off, share of the bearings, nothing inside the blanket).

Goldens: core and area tiles of airless worlds and of worlds with lakes move, on purpose (re-blessed).

## Diagnosed, not built here

**Mars's cap.** Ice on a dry world's ground is set by one rule, annual-mean temperature under `cold_trap_k` 165 K
(base-surface), which holds poleward of about 69°: 6.5% of the ground, where the real residual caps are under 1%.
At a date the air's seasonal frost (W8) adds to it. The cause is that the climate's seasons are worked out on bare
ground's albedo with no frost buffering: at the pole 265 K at midsummer and 99 K at midwinter, below CO2's frost
point. An honest cap needs the ice's own balance (its albedo and latent heat in summer, the CO2 frost floor in
winter) and a vapour stability test (Mellon and Jakosky 1993: ice lasts where the year's mean saturation vapour
density at its surface is under the air's). That is climate work, not a constant to move.

**Io's marks.** Io's sulphur is one share over the whole world (stains.rs), so it can only tint. The marks need
(1) vents as facts with their fresh silicate lava uncoated (dark paterae), (2) plume deposit rings around them
(the same ballistic sums as `plumes.rs` links 3 and 4, for S2 and SO2 at magma temperature, laid like these rays),
and (3) measured reflectance rows for SO2 frost and red short-chain sulphur, which the sheet still lacks (TRUE4
part 2). (3) is a data search; (1) and (2) are a package of their own.

**Mercury's colour.** Mercury's bare ground reads the Apollo soil rows: 95% "regolith" as mature highland soil and
5% plains as mature mare soil, so its plains draw as dark lunar seas. Mercury's lavas are low in iron, and its real
plains are as bright as or brighter than their surroundings; its darkening agent (graphite in the low-reflectance
material) is not modelled. The fix is ground rows chosen by the rock's iron and carbon, which needs an FeO table
(PQ6b's open item), not a Mercury special.
