# GZ15: one place for each halo, and its drift

Grand zoom design 6.3 points 6 and 7. Built 27 Nov, on top of GZ13; PR after GZ13 in the core lane. The crash zoom (PR 716) needs it: galaxies near home jumped by up to about 7 Mpc at the seam between the web and Galaxies nearby (GZ0's measure).

## What
- `sse-cosmos` `Haloes::place(cache, halo, a)` gives three things:
  - `position`: where the web's own truncated Zel'dovich step has carried the halo's matter by scale factor `a`. This is the step the web cube already takes, on the same octave and growth.
  - `start`: the catalogue's position. The cell is still keyed by it.
  - `velocity_kms`: the step's peculiar velocity, v = a H(a) f(a) times the displacement, with f = d ln D / d ln a taken by a centred step.
- Everything reads that one place:
  - `halo_cell` gives `position_mpc` (the place today), `start_mpc` and `drift_kms`.
  - `home_galaxy` and the galaxy chart's `home` do the same.
  - `galaxies_seen` (the sky and Galaxies nearby) works out distance and direction from home's place, both at the observer's time.
  - The web cube is unchanged; it was already at the place.
- Redshift: a galaxy's drift against ours along the line of sight adds a Doppler shift, (1 + z) = (1 + z_cos)(1 + v/c). The sky answer now gives `redshift` (the whole), `redshift_expansion`, `drift_kms` and `radial_kms`. The luminosity and angular distances keep the expansion's z.
  - This retires F37's "Hubble flow alone, so the nearest galaxies all recede".
  - Satellites keep their own orbits and carry no drift.
- Fudge F37d covers what is still simplified:
  - One linear step, with no second-order term.
  - A bound group's members keep the web's flow rather than orbits of their own.
  - Reaches and neighbours are still chosen by starting points.

## Tests and goldens
`gz15_tests` (2):
- A galaxy sits in one place in the cell, the cube and the sky.
  - Home's cell matches the cube's galaxies to 1e-9 Mpc. Before GZ15 they were the median 0.1 to several Mpc apart that GZ0 measured, so this check is red without the change.
  - The sky's distance matches the cell's to within the Sun's offset from home's centre.
- Every galaxy drifts (10 to 3000 km/s), and its redshift carries its radial drift exactly.

Goldens:
- The core golden `contract.jsonl` moves on purpose: galaxy positions, distances, redshifts and magnitudes in `sky_from_here`, `halo_cell` and `galaxy_chart` lines.
- Area goldens move where they read the sky or a halo's place.

## Left
- "Find a home" still ranks by starting places (GZ12's search reads cells and neighbours by start). Changing it would change which halo is home in every universe, so it needs its own core slot if wanted.
- The Galaxies nearby screen could show `drift_kms` as Motion arrows (GZ16).
- `place_chain` (GZ2) reads the place and its drift for the web and cluster rungs. That is on its branch, after this PR.
