# PQ19b: the winds that make Mars's markings

Track PQ (picture quality of worlds), second part of package 19 (first part: `handover/packages/PQ19.md`, PR 937). Asked
by the coordinator on 3 Dec 2026 under Alex's 2 Dec words ("fix the underlying systems and speed them up where
possible"): the winds that cause Mars's real markings (slope winds, the strongest season's winds, dust devils), one
general mechanism, quick sums per planet. Built by the thread "Show dark and bright ground from dust".

## The cause

PQ19 swept only 10% of Mars's bare ground (about a third measured), all of it in the 45° to 60° belts and Hellas. Two
faults, both in how the lifting was counted, not in the winds' size:

1. **The winds were averaged before the lifting was worked out.** Lifting rises with the wind as a Weibull tail
   (exp(−x²)), so the strongest season's winds do nearly all of it. The annual mean band wind hid them. Counting the
   strippings season by season (the mean of each season's own rate) is the fix, not a tune: it is the same law,
   applied in the right order.
2. **The mantle law counted any stripping as a whole removal, against a fixed fallout.** With the seasons' winds, every
   cell from 15° to 80° has strippings far more often than once per mantle's growth, so h = F/n swept 94% of Mars. The
   real constraint is that dust is conserved: what falls was lifted somewhere (Christensen 1986: dust from global
   storms settles evenly and is removed only from the dark regions). So each cell lifts the land's fallout in
   proportion to its own rate of strippings, and keeps a mantle only where it lifts less than it receives.

## What changed

**Block** `sse.surface.dust_mantle` 2.0.0: inputs `dust_lift_ratio` r (a cell's strippings a second over the land's
area-weighted mean) and `exposure_age` t; h = F max(1 − r, 0) t; cover 1 − exp(−2h/h_τ) as before. Kind
`surface.dust_strip_rate` replaced by `surface.dust_lift_ratio`. Christensen 1986 added to its references.

**Grid** (`cover.rs` `dust_mantle_grid`): two passes. First, each land cell's strippings a second, the mean over the
climate's seasons of each season's wind through W9's `mean_wind_with` (new in `saltation.rs`: `mean_wind` with the zonal
wind given), with the cell's thresholds worked out once; second, the ratio to the land's mean and the block. With no
seasons the annual wind is the one season. With no lifting anywhere every cell keeps its mantle, as before.

## Measured (Sol, level-0 tiles, share of bare ground under less than half a mantle)

| World | PQ19 | PQ19b | Note |
|---|---|---|---|
| Mars | 10% | 34% | about a third measured; albedo 0.21 swept, 0.30 mantled |
| Venus | 100% | 52% | its air starts sand everywhere, but conserved dust must land somewhere |
| Titan | 0% | 35% | its winds start sand about once in 40 years; with conserved dust the split no longer depends on the fallout rate (real Titan: dark equatorial dune seas, bright mantled uplands) |
| Earth | not measured | 58% | most of it is rain washing the mantle into the soil, as in PQ19 |
| Moon | none | none | no air |

Where Mars is swept now: the 55° to 80° belts of both hemispheres (where the cap's seasonal winds and lofting peak), and
low-lying patches between 30° S and 30° N; the high ground stays mantled (mean height swept 240 m against 670 m
mantled), and the equator's calm band is all dust. So longitudinal markings now appear, set by height through the air's
density. The real Mars's dark regions are 0° to 40° S plus Acidalia, and its polar regions are mixed; ours depend on
where the generated Mars puts its low ground.

The kernel test `mars_dust_mantle_leaves_swept_rock_dark` now asks for a swept share between 20% and 50%: PQ19's 10%
fails it.

## Slope winds and dust devils: set aside, with reasons

- **Slope winds** (Prandtl's katabatic flow, u ≈ 0.32 ΔT g/(T N), independent of slope) need the night inversion ΔT,
  which needs the ground's daily swing, which needs each world's ground thermal inertia. The climate has one value
  (1500 SI, Earth's soil) for every world; Mars's is about 250, and the inertia itself depends on the mantle (dust about
  50, rock about 500), a loop. Building that loop is a package of its own, and with one inertia for all worlds the
  answer would be a number chosen for Mars.
- **Dust devils** need the daytime boundary layer's depth and heat flux (for Rennó's thermodynamic speed or Beljaars's
  convective gust w*) and a rate of devils per area; none is worked out, and the rate has no general physics.
- Fudge row `pq19-band-winds-only` names both, with the inputs they need.

## Cost

The grid: about 19 ms a world in release (16,200 cells, 12 seasons; was 7 ms with one wind), worked out once per world
and cached with the layers. Thresholds are per cell, only the Weibull tail is per season. Nothing heavy; no shader
needed.

## Fudge rows

New `docs/fudges/0140-surfaces-a-fudge-register/pq19b-lifting-shared-by-strippings.md` (lifting shared by strippings,
not sand flux; seas made good by new dust); `pq19-band-winds-only.md` rewritten (seasons now in, slope winds and devils
still out); `pq19-one-dust-fallout.md` notes the fallout now sets only how fast fresh ground gathers dust.

## Goldens

Core: `tests/golden/contract.jsonl` (the surface survey tile's `dust` values), in the core lane as the coordinator sets.
`tests/golden/surface-cover.json` (Earth's dust layer), and the reach file for the block.

## Next

Per-world ground thermal inertia, then slope winds; convective gusts once the boundary layer is worked out; W9's dune
activity could take the same season-by-season count (it still uses the annual wind).
