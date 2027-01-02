# PQ19d: Olympus Mons and Valles Marineris from space

1 Jan 2027. Thread "Fix speckled clouds and flat land from space". On the RTX 4070 in True the highlights cards of
Olympus Mons and Valles Marineris read as dark stains with blocky edges and no relief.

## Cause

Mars's real height map has the slopes (Olympus Mons 7° on one tenth of its ground, 21° at most; the canyon 15° on its
walls) and the globe's light draws them. Two other things spoilt the picture.

1. **The haze was laid twice and hid too much**: `FE3k-the-ground-through-its-haze.md`.
2. **The dust was worked out in squares.** Where the night's drainage winds sweep the ground clear (PQ19c) was held on
   a 2° grid, 118 km a square on Mars, and every sample read between its corners.

## Changed

- **PQ19d, `cover.rs`.** `DustWinds` keeps what the winds lift by latitude, height, drainage and the way it runs. A
  sample reads it with its own height and drainage (`mantle_at`). `Drainage` reads the slope over three widths, 237,
  59 and 15 km on Mars, worked out for each world from how far the night's air runs. Air let go down a slope is at
  full speed U once it has come down U/N (new block `sse.climate.slope_wind_fall`), so a canyon wall sets its own wind going within a few kilometres and a
  shield's flank needs hundreds. The strongest counts.
- A locked world's endless night gave the drainage an infinite turn, whose sine is no number, so it read as no wind.
  It is now a very long night.
- The grid's sand sums are read off one curve a height, not run for each cell.

- Slopes are read from heights smoothed over their width (`Measured::height_soft`, a quadratic B-spline), half of it
  apart. Four plain heights a whole width apart counted a cliff whole inside a square and not at all outside, which drew
  strips and square corners on the RTX 4070 (2 Jan 2027).

## Checked

- Mars's swept share of bare ground: 19.5% (17% at IC3), by band 90S-55S-30S-0-30N-55N-90N 0.78 0.25 0.18 0.16 0.09
  0.14. Its swept ground reflects 0.099, its mantled ground 0.296.
- Tests hold the table's lifting to the sum it is read off, within a tenth on average where it decides between dust and
  bare rock, on every world the surface tests build.
- The cone test (`slope_winds_sweep_a_cones_flanks`) was lit by Earth's sunlight until PR 1613 gave its Mars 586 W/m². In
  the right light its cone, a rise of half a degree, keeps a mantle on 0.68 of its flanks (0.12 under the old rule, which
  had the night's air at full speed on any slope) against 0.83 on the plain. A cone shaped as Olympus Mons is swept bare
  (0.00), so the test now asks that of it, with the same limit, and of the rise only that it keeps less than the plain.
- How wide the widest slope may be is two cells of the grid, so the rise reads 0.85 on a grid twice as fine.
- Pictures of both cards before and after, headless.
- Time, one run each in Node on the built engine: Mars's six first ground tiles 5.7 s against 4.7 s before, Earth's 4.1 s
  against 3.8 s.
- Stored answers: core line 161, areas ground 5 and 14, landforms 7 and 13, `surface-cover`. Only dust and what reads it.

## Left

- The smoothed slopes are not yet seen on the PC.
- Real Mars is darkest in Syrtis Major and Acidalia, which need the winds that cross the equator
  (`pq19-band-winds-only`).
