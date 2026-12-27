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

## Looked at and left: a giant's size

A flat 11.2 Earth radii in `violent.rs` and `early.rs`. `sse.planet.radius_from_mass` (Chen and Kipping 2017) was tried on 315 made systems (11 giants): giants came out at 11.7 to 13.9. It is a fit to known worlds, many of them hot and swollen, and it gives Jupiter 13.8 (measured 11.2) and Saturn 11.8 (9.4), so it would make cold giants worse. A giant's size needs a law with its mass, core, age and starlight in it (Fortney, Marley and Barnes 2007 is the usual one). Not built; the fudge register's row "Giants all 11.2 R_E" keeps the comparison.
