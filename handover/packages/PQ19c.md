# PQ19c: slope winds and daytime thermals lift Mars's dust

Track PQ (picture quality of worlds), third part of package 19 (`PQ19.md`, PR 937; `PQ19b.md`, PR 955). Asked by
Alex on 4 Dec 2026 through the coordinator ("Yeah... push on" to starting the wind work so Mars gets its real dark
markings). Built by the thread "Show Mars's real dark markings".

## Where it started

The picture-quality status row still read PQ19's 10%. On main (c0fcbd50, after W10 PR 980) Mars measured:
44% of bare ground swept, by band of latitude (90S-55S-30S-0-30N-55N-90N) 0.90, 0.07, 0.62, 0.52, 0.15, 1.00. So
the tropics were already mostly swept and the mid-latitudes dusty; what was missing was the ground's shape: the
pattern within a band followed height alone (through the air's density), and the steepest regional slopes (shield
flanks, basin walls) were the most dusty ground on the planet (15 to 20% swept), because they are high.

## What changed

**Block** `sse.climate.slope_wind` 1.0.0 (climate formulas): Prandtl's katabatic jet speed
e^(−π/4) sin(π/4) ΔT g/(T N), independent of slope, times the mean over the night of its start from rest at the
frequency N sin α (Fedorovich and Shapiro 2009): 1 − sin x / x, x = N sin α t_night. Gentle slopes never get going
before dawn; steep ones reach full speed. No tuned constant. Six new kinds in `sse-atoms`.

**Grid** (`cover.rs` `dust_mantle_grid`): per season, W10's `daytime_for` gives each band's ground swing about the air
and its w*. Each cell's lifting is now half day, half night (`wind10.convective_day_share`):

- day: the band wind with the thermals' spread (κ/2)^⅓ w* in quadrature;
- night: the band wind plus the drainage down the cell's regional slope (`slope_at`, central differences on the 2°
  grid), added as vectors: |V + s|² = M² + 2 ts u s e_east + s², so slopes draining with the band wind lift far
  more than those draining against it.

The night's cooling ΔT is the ground's daily swing about the air. A locked world's night never ends.

## Measured (Sol, level-0 tiles; test `mars_dust_mantle_leaves_swept_rock_dark`)

| | main | PQ19c |
|---|---|---|
| Mars swept share of bare ground | 43.6% | 39.3% |
| by band 90S-55S-30S-0-30N-55N-90N | 0.90 0.07 0.62 0.52 0.15 1.00 | 0.94 0.07 0.56 0.42 0.17 1.00 |
| grid cells with regional slope sine 0.01 to 0.02 / over 0.02, swept | 20% / 15% | 98% / 100% |

Map (dust grid, not a render): the shields keep dusty summits inside swept rings on their flanks, the basin walls and
the edges of the tropical swept belt turn ragged, and the polar ground gains streaks. The markings still run mainly in
bands of latitude, with a thin calm line on the equator.

Real Mars's dark regions are mostly 0° to 40° S plus Acidalia: our southern tropics are the most swept non-polar band,
which matches in kind. Syrtis Major and Acidalia cannot appear where they are: Sol's Mars has generated heights, not
its real ones.

## Why the effect is small

The mantle reads blown sand's stand-in wind (`saltation.ten_metre_share` of the upper wind, fudge row 0100), which
runs at 18 to 30 m/s on Mars against a true 2 to 8. The drainage on the generated Mars's gentle 2° slopes is 1 to
5 m/s, the thermals 2 to 4, so they change the lifting only where they are strong or blow with the band wind. The real
fix is W10's route 3 (Sullivan and Kok 2017's sporadic sand start-up), after which the mantle reads the one
near-ground wind and these winds count fully. Named in fudge row `pq19-band-winds-only`, with the meridional Hadley
flow at the ground (the cause of the calm equator line) and dust devils.

## Cost

The grid gains one `daytime_for` per season (a few operations per band), one block run per land cell, and a second
lifting sum per season (day and night). Measured in release on Mars's 16,200 cells and 12 seasons: about 28 ms a
world on main to about 45 ms, worked out once per world and kept with the layers. Nothing heavy; no shader needed.

## Evidence

- New test `cover::slope_wind_tests::slope_winds_sweep_a_cones_flanks`: a 6 km cone on a flat Mars. Without the
  slope wind its flanks keep a full mantle (cover 1.00, seen red), with it they are swept (0.00) while the plain round
  it keeps 0.25. `slope_points_downhill` checks the slope's sine and direction.
- `mars_dust_mantle_leaves_swept_rock_dark` prints the swept share by band of latitude; its 20% to 50% floor holds.

## Goldens

Core `tests/golden/contract.jsonl` (surface survey tile `dust`), `tests/golden/surface-cover.json`, reach file for
the new block.
