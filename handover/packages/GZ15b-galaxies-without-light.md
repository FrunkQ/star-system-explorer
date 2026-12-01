# GZ15b: the neighbourhood's galaxies without their light

Asked 28 Nov by the crash zoom thread (FL5) through the coordinator: Galaxies nearby has no honest coarse picture. The full sky read takes about 10 s on their machine, and the web cube's own galaxies cannot stand in for it. Built on GZ15, so the cube, the halo cells and the sky already put every galaxy in one place.

## What
`sky_from_here` takes three new options. All default to what it did before, so no golden moves.
- `galaxy_light: false` lists every galaxy in reach, nearest first. Each comes with its place (distance, direction, l and b), drift and radial speed, redshift, type, halo and stellar masses, and shape. It does no light work: no magnitudes, colours, dust in front, or `limit_mag` cut.
- `min_halo_msun` leaves out galaxies in lighter haloes before they are grown.
- `galaxy_reach_mpc` lists galaxies out to that distance, at most the sky's own reach (12 Mpc). Fewer halo cells are read.

A galaxy listed without light has exactly the same place, drift, type and masses as when it is lit. The test checks it field by field.

## Where the time goes (cloud container, seed "t", 46 cells, 5295 haloes)
| Read | Time | Galaxies |
|---|---|---|
| Full sky, galaxies only | 22 s | 4354 |
| Light off | 16 s | 4363 |
| Light off, haloes from 1e11 | 9 s | 627 |
| Light off, 6 Mpc | 6.5 s | 1480 |
| Light off, 6 Mpc, haloes from 1e11 | 3.5 s | 236 |

About 7 s is making the 46 halo cells, about 6 s is growing each galaxy (G3), and about 6 s is the light and dust. Working the cell bin table once per read instead of once per cell saved nothing: the cell's cost is each halo's keyed position candidates on the web's finest octave.

## Tests
`gz15b_tests` (1): at a 4 Mpc reach, every galaxy the sky lights is in the dark list at the same place, drift, type and masses. The dark list is nearest first and carries no light fields, and the halo floor leaves out exactly the light ones.

## Left
- Keep halo cells (and grown galaxies) between reads in the kernel, so a second read and the other levels reuse them. That is the next big saving; it needs a per-universe memo.
- Galaxies nearby could ask the coarse picture first (6 Mpc, haloes from 1e11) and then the full one. That is the crash zoom thread's call.
