# GZ2: `place_chain`, one read for the whole chain

Grand zoom design 6.3 point 3 (accepted 25 Nov). Built 27 Nov on top of GZ13 (star slots) and GZ15 (one place per halo), PR after GZ15.

## What
- Kernel op `place_chain {address, at_s?, lat_deg?, lon_deg?}` (read only, GM machine): for a system, a body in it, or a site on a body, every rung from the cosmic web down. Each rung gives its target, parent, frame, position, velocity, natural size and orientation, with honesty marks.
- The rungs and their targets:
  - `web`: the halo cell (the web's knot) holding home, in the universe's comoving grid, Mpc.
  - `cluster`: the home halo from the cell's centre, Mpc. Its size is R_200 today, and its pole is the web's z (F37).
  - `galaxy`: the 10 pc star cell holding the system's slot star, galactocentric, kpc. Its velocity is the local standard of rest at the cell's centre (the rotation curve there).
  - `stars`: the slot star from the cell's centre, in the star grid's axes at the date, pc. Its velocity is measured against the local standard of rest at the star. Its size is the system's reach (the farthest body from the barycentre), and its pole is the system's frame in galactic Cartesian (F38).
  - `system` (when a body is asked for): `orbits_at`'s place from the barycentre, au. Its velocity is a 600 s difference, and its size is the body's radius.
  - `world` (with lat and lon): the site in body-fixed km, with the ground's speed from the spin.
- Marks, as `{on, mark, why}`:
  - `authored`: map-placed, or an authored phase.
  - `chosen`: the GM's home, or the GM's slot.
  - `fit` and `best near`: found by a search.
  - `authored over`: the system's star laid over the drawn one.
  - `moved on`: a star's address keeps the cell it was drawn in.
  - `drawn`: a keyed phase, or the system frame.
  - `assumed` and `stand-in`: shortcuts in the fudge register (F37 for the disc's pole).
  - `not modelled`, `local rest` and `missing`.
- Session `placeChain(address, {at_s, lat_deg, lon_deg})`, types `PlaceChain` and `PlaceRung` in `ui-contract/galaxy.ts`. Perf chunk "Galaxy and cosmic web".

## Found on the way
The star grid turns at a fixed 26.83 km/s/kpc (`cell_rotation_kms_kpc`), and the rotation curve need not match it. On seed `pc` the home's circular speed at 6.8 kpc is about 295 km/s, so a star "against its cell" moved at 190 km/s. The rung therefore measures it against the local standard of rest: about 90 km/s for that hot orbit.

## Tests and goldens
- `place_chain_tests` (2):
  - Every rung agrees with the op that owns its level (`home_galaxy`, `star_slot`, `orbits_at`), and the site sits on the surface. The speed check fails on the first build, which measured against the grid.
  - Every shortcut and choice is marked, including a GM-chosen home.
- New golden area `place-chain`. The core golden does not move.

## Left
- GZ15 is in: the cluster rung is the halo's place today with its drift (`home_galaxy`'s `position_mpc` and `drift_kms`); the web rung is a fixed grid box, at rest. Neither carries `not modelled` or `stand-in` any more.
- A body's pole direction (only the tilt is in the record).
- Positions of bodies inside the system frame are not yet turned into the galaxy's axes. The stars rung's pole gives the turn.

## Merging main after TP4 (28 Nov)
`place_chain` takes a date (`at_s`), so TP4's check asks a process to name it. `orbit.kepler` lists it: the fastest motion the chain reads at a date is a body on its orbit (the system rung, read from `orbits_at`); the galaxy rungs move far slower. The base-time stack hash moves with it.
