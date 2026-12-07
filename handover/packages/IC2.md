# IC2: when in its seasons each world is closest to its star

Built by the thread "Build seasonal ice caps in the climate", 7 Dec 2026, after IC1 found the climate's
`perihelion_lon_deg` was 0 for every kernel world (perihelion at the northern spring equinox), whatever its orbit.

## What changed

- **`orbits::perihelion_seasons` (kernel, new).** The solar longitude at perihelion of every orbiting world, from the
  kernel's own placing so the seasons agree with the drawn sky. The orbit that makes the world's year (its own round a
  star, or its planet's) gives the orbit's pole n and perihelion direction p: a measured series by its state at the date,
  else the orbit's elements. The world's spin axis s is a held spin model's pole (the lock turns the face, never the
  pole), else the axes it is drawn by (the tides' lock or its tilt). Northern spring is the Sun's direction s × n; the
  answer is the Sun's direction at perihelion, −p, measured round n. A spin model whose prime meridian runs backwards
  (the IAU's Venus, Uranus, Triton) spins about the opposite of the pole it names north, so the climate's north is the
  spin axis, the same one its tilt over 90 degrees means. None for a round orbit.
- **`Body::perihelion_ls_deg`**, filled in `adopt::worlds_at` for catalogued and formed systems alike; the climate reads
  it (`sse-surface/src/climate.rs`) when no explicit value is given. The drawn season (PQ15's year phase) and the
  ice-age spin history start from it too.
- **Pluto's orbit orientation** in base-sol (`scripts/build-base-sol.py` `ORIENT`): inclination, node and argument of
  periapsis from the NSSDCA sheet's J2000 mean elements. No motion series places Pluto, and without them its orbit lay
  in the ecliptic with perihelion on the x axis.

## Results (kernel's Sol, `perihelion_tests.rs`)

Earth 282.9 (the Sun's longitude at perihelion), Mars 251.0 (Piqueux et al. 2015: 251), Jupiter 58, Saturn 276,
Titan 276 (its pole is Saturn's), Neptune 352, Uranus 3, Triton 183, Pluto 4.5 (equinox 1988, perihelion 1989).

## Found, not built

- Moons with no spin model (Saturn's small moons, Pluto's) take their pole from their orbit facts, whose inclinations are
  printed against the host's equator but read in the ecliptic frame; their timings (Daphnis 156) are not right yet. The
  fix is moon orbit frames, not this package.

## Tests and goldens

`perihelion_falls_in_the_published_season` (red with the fix removed: no timing at all, the index panics) and
`the_climate_reads_the_perihelion_season` (the weather op's Mars conditions carry 251; before, 0). No golden moved,
core or area: `cargo test --release --workspace` green unchanged.
