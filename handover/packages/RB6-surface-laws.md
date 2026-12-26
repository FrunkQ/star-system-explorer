# RB6 (surface): the surface engine's laws are blocks

From Alex's "yes to all - get the core engine fixed ... Also align all the physics and the collapse engine" (26 Dec 2026).
The surface engine held 178 laws in Rust, the most of any engine, where nobody could see or change them.

## Done

66 formula blocks in `packs/base-physics`, each with words for every port, a source and an example, and the engine runs them:

- **Craters** (`sse.crater.`, 13): how many the Moon's clock gives, their sizes, bursts, crowding, fading, shapes, gravity's
  part, what air stops, lava floors, roofs cut through.
- **Chance** (`sse.chance.`, 8): even draws in a power law or a logarithm, the chance that nothing happens, renewals.
- **Volcanoes, landforms, caves** (`sse.volcano.`, `sse.landform.`, `sse.cave.`): heat's drive, shield sizes, rifts, how
  common and how sharp a landform is, how hard rivers and ice cut, how the crust floats, lava tubes and their roofs.
- **Plates, ice sheets, heat** (`sse.plate.`, `sse.ice.`, `sse.heat.flow_between`): plate speed and changes of course, the sea
  floor's sinking, the height rock can hold, the thickness of an ice sheet.
- **Stains, cores, plumes, ground, air and seas** (`sse.surface.`, `sse.interior.`, `sse.orbit.mean_motion`, `sse.ocean.`,
  `sse.weather.`): rust, tholin and sulphur, haze, iron's melting and squeezing, roundness, vents, the day's and the
  season's warmth in bare ground, a column of air, how far seas spread.

Seven shapes asked at every point of a tile stay in Rust for speed and show as locked code blocks (`profiles.rs`):
`sse.crater.profile`, `sse.volcano.shield_profile`, `sse.landform.line_profile`, `round_profile`, `small_profile`,
`sse.weather.zone_share`, `storm_shade`.

Everything about directions, caps and distances on a sphere goes through `sse_core::sphere`, and lists of draws through
`Draws`, shared with the weather engine; the surface's own copies are gone. Constants that were a law's numbers are gone
too: the block's settings are the only copy, and the fudge register points at them.

Loops hold their laws once (`laws.rs`: `CraterLaws`, `LandLaws`, `held`); rivers' cutting runs down the whole map at once
(`Law::run_many`). A block edited until it refuses its numbers answers 0, so the ground goes without rather than failing.

Tests: `sse-surface/src/rb6_tests.rs`.

## Laws that exist twice (accepted by the coordinator 26 Dec 2026, not done here)

Each was copied exactly, so nothing moves. They go in a later batch of their own, because each moves worlds a little:

| Now | Then | Why |
|---|---|---|
| Craters and landforms read heat flow between two dates in a straight line; plates read it in the logarithm | `sse.heat.flow_between` for all three | radioactive heat dies away exponentially |
| `survey.rs::day_hours` works a locked world's year out in AU and years, with 8,766 hours | `starlight::orbit_days` | it uses the world's own masses, as everything else does |
| The quick sketch counts a giant's bands by `sse.weather.sketch_bands` | `sse.climate.giant_jet_count`, and `sketch_bands` retired | the weather's count comes from its winds |
| `plumes.rs` works a plume's height out itself | `sse.surface.plume_flight` | the same law, only its last digits differ |

Also found: caves drew their number of passages with a copy of the Poisson draw that never went over 50 on average; they
now use the shared one, which has no such limit. Below a mean of 30 the two are the same.

## Did any world change?

Ten worlds (Mars, Moon, Io, Europa, Titan, Venus, Earth, Ganymede, Mercury, Jupiter) were asked for whole tiles, landmarks
and the ground close up, in the browser's kernel, before and after. Every number is the same but one: how much airless ground
warms by day (`swing_k`), on the Moon and Mercury, moves in its tenth digit. The old code worked the Stefan-Boltzmann
constant out from its parts; the block reads it from the data sheet, as every other block does.

## What starts it

`sse_physics::starts::ENGINES` has the surface engine's row: it starts when True draws a world, and its stages are the ones a
real survey says it ran (`survey_tests.rs::every_fixture_surveys` holds the two together).

## Speed

In the browser's kernel in Node, best of two runs taken turn about with the old kernel, seconds before and after:

| World | Map tiles | Landmarks | Ground close up |
|---|---|---|---|
| Mars | 3.9, 4.5 | 1.3, 1.5 | 1.8, 2.8 |
| Io | 1.1, 1.4 | 0.35, 0.33 | 0.48, 0.62 |
| Titan | 1.4, 1.6 | 0.30, 0.32 | 0.42, 0.59 |
| Moon | 2.1, 1.9 | 1.2, 1.2 | 0.63, 0.69 |
| Venus | 2.0, 2.3 | 0.30, 0.28 | 0.66, 0.93 |
| Earth | 2.4, 2.6 | 1.2, 1.4 | 1.5, 1.7 |

About 15% more in all. Nearly all of it is the search for each crater's date, which asks `sse.crater.moon_count` some 50
times a crater with only the date changing: the case the formation work's `Law::fixed` is for. Use it here once it is on main.

Two repeat asks went, with no answer changed: the renewals of the ground in each span of a world's past are worked out once
for the world and not once for each crater, and the search for a crater's date stops when no number is left between its ends.
