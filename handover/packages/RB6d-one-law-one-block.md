# RB6d: one law, one block

Laws that were written twice, joined on the coordinator's picks of 27 December 2026 (Alex's "yes to all" to the audit of 26 December). Each moves made systems or drawings, so this takes a core golden turn.

## Formation's

- White dwarf size: `sse-nebula` runs `sse.remnant.white_dwarf_radius` (Hurley 2000), as the star's life does. White dwarfs in nebulae grow 2.7 per cent.
- A star's contraction: `sse.star.contraction_time` now takes the settling time from `sse.star.thermal_timescale` and says how many it takes (2, the whole binding energy). The typed 31.4 million years is gone, and a changed G is followed.
- Hill radii in the violent years, leftovers and pins: `sse.stability.hill_spacing` and `sse.orbit.hill_radius`.
- Escape speeds in the violent years: `sse.planet.escape_velocity`.
- A black hole's size: twice `sse.gravity.gravitational_radius`.
- `leftovers.rs::far_tail`: the last term's sign put right (Euler and Maclaurin: plus).

Systems move in about the ninth digit or beyond: the largest relative change in formation's goldens is 1.1e-9 (one envelope's share).

## Weather's

- The cold air above the weather: every world runs `sse.weather.skin_temperature`; `sse.weather.tropopause_temperature` is gone.
- Weather's code blocks are made by `sse_flow::code`, as the climate's and formation's are; its own copy of that helper is deleted.

The app's kernel is 23.17 MiB with this in (limit 25). A star's age on the main sequence moves with the contraction time, so the Sun's luminosity moves by one part in ten million.

## What moves in the kernel's goldens, and why

Every changed line of `contract.jsonl` (25 of 380) and five area files was compared field by field. No class, count, name or list length changes; no world gains or loses a body. The causes were separated by putting the old contraction constant (31.4 for 31.3993 million years) back and comparing again.

| Cause | Largest change | Where |
|---|---|---|
| White dwarf size, Hurley 2000 for Nauenberg 1972 | 5.2 per cent | a planetary nebula's light, response 135: the star is 2.7 per cent larger, so 1.2e45 ionising photons a second for 1.1e45 |
| A black hole's size, 2GM/c² for a rounded coefficient | 0.12 per cent | area kernel, response 25: 106.19 to 106.32 km for 36 solar masses; the temperature read for it 0.06 per cent lower |
| Contraction time from G, the Sun and the year, for a typed 31.4 | 2.3e-5 | the date a star lights up, 830 to 1,210 years earlier; the Sun's light today moves 1e-7 with it |
| `far_tail`'s sign | 9.4e-9 | a small body's weathering and last break-up date |
| Order of sums (Hill radii, escape speeds) | last digits | ids and state hashes only |

Joined again to main with the galaxy discs (PR 1404) and the sea and air work (PR 1380): the same lines move and no others. `traveller-codes.json` moves by one record hash, a grown system's, for the contraction time; its codes, worlds and belts are the same. Epoch `crates/sse-core/epochs/2026-12-27-one-law-one-block.md`.

The contraction change shows larger where a value is read on a steep slope or a rounding edge, and all of these go when the old constant is put back:

- A close pair's line writes a row when something has changed by a set share. One row in each of two pairs now lands on a neighbouring step (one later, one earlier): 379.32 to 379.80 and 11,109 to 11,054 million years, so the row's star is 28 and 3 per cent different. This is a printed row landing on another time step, not a change in the physics: every other row of the two pairs agrees to 6e-6 or better.
- A gas stream's gravity map has one cell beside its balance point, where the value is 2e-8 of the peak: it reads 28 per cent different.
- A neutron star read 1,900 years after its birth is 1.7 years older (0.09 per cent), and its spin-down 0.14 per cent weaker.
- A star just stripped to a white dwarf, in a close pair, is read 450 years later as it cools: its light differs by 0.7 per cent.
- A world's `water_degassed`, where water in and out balance, is the leftover of two equal numbers: it is the last digit of the sum, and flips sign.

## Looked at and left: a giant's size

A flat 11.2 Earth radii in `violent.rs` and `early.rs`. `sse.planet.radius_from_mass` (Chen and Kipping 2017) was tried on 315 made systems (11 giants): giants came out at 11.7 to 13.9. It is a fit to known worlds, many of them hot and swollen, and it gives Jupiter 13.8 (measured 11.2) and Saturn 11.8 (9.4), so it would make cold giants worse. A giant's size needs a law with its mass, core, age and starlight in it (Fortney, Marley and Barnes 2007 is the usual one). Not built; the fudge register's row "Giants all 11.2 R_E" keeps the comparison.

Two more files move for the same cause, the star's settling time (2.3e-5 of it): `time.json` (every date about 1,167 years earlier, 1.1e-7 or less of the date) and `time-generated.json` (dates by 2.3e-5 or less, and the digests that carry them). No event is added, lost or reordered.

A typed surface temperature now stands exactly as typed. It was multiplied and divided by the same light, which could miss it by the last digit (250.00000000000003 K for a typed 250 K); under the light it was measured in, the value itself is used (`Ctx::t_surface`, `crates/sse-surface/src/lib.rs`). No golden moves for this.
