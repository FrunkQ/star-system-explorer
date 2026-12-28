# RB6 (surface): the surface engine's laws are blocks

From Alex's "yes to all - get the core engine fixed ... Also align all the physics and the collapse engine" (26 Dec 2026).
The surface engine held 178 laws in Rust, the most of any engine, where nobody could see or change them.

## Done

73 formula blocks in `packs/base-physics` (71 since 28 Dec, when two were retired for better ones), each with words for every port, a source and an example, and the engine runs them:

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

- **Rivers** (`sse.surface.bankfull_channel`, `water_below_bankfull`, `braid_slope`, `bed_drag`, `river_gravel`): how wide
  and deep a river cuts, how it shrinks between floods, when it splits, whether it moves its stones. The size of river gravel
  was written twice, in `rivers.rs` and `ground.rs`; both ask the one block.
- **The height map** (`sse.surface.bump_height`, `unseen_height`): how tall ground is at each size, on a generated world and
  below what a real world's map can show. The atlas works its octaves out once when it is made, not at every sample.

Seven shapes asked at every point of a tile stay in Rust for speed and show as locked code blocks (`profiles.rs`):
`sse.crater.profile`, `sse.volcano.shield_profile`, `sse.landform.line_profile`, `round_profile`, `small_profile`,
`sse.weather.zone_share`, `storm_shade`. They stand on the one helper for code blocks, `sse_flow::code`.

Everything about directions, caps and distances on a sphere goes through `sse_core::sphere`, and lists of draws through
`Draws`, shared with the weather engine; the surface's own copies are gone. Constants that were a law's numbers are gone
too: the block's settings are the only copy, and the fudge register points at them.

Loops hold their laws once (`laws.rs`: `CraterLaws`, `LandLaws`, `held`); rivers' cutting runs down the whole map at once
(`Law::run_many`). A block edited until it refuses its numbers answers 0, so the ground goes without rather than failing.

Tests: `sse-surface/src/rb6_tests.rs`.

## Laws that existed twice, now one each (28 Dec 2026)

Accepted by the coordinator on 26 Dec 2026 as a batch of their own, because each moves worlds a little:

| Was | Is | What moves |
|---|---|---|
| Craters, landforms and life's reading of a world (`sse-kernel/src/life.rs`) read heat flow between two dates in a straight line; plates read it in the logarithm | `sse.heat.flow_between` for all | Craters' and landforms' dates, and lava plains: the Moon 11.3% to 9.7%, Mercury 7.0% to 5.9%, Mars 24.4% to 19.5% |
| `survey.rs::day_hours` worked a locked world's year out in AU and years, with 8,766 hours | `starlight::orbit_days` | Its day counts its own mass: the Moon's is 655 hours, was 659 |
| The quick sketch counted a giant's bands by `sse.weather.sketch_bands` | `sse.climate.giant_jet_count`; `sketch_bands` is retired | Jupiter's sketch has 13 bands in each half, as its cloud deck does, not 6 |
| `plumes.rs` worked a plume's height out itself | `sse.surface.plume_flight` | Last digits |

The logarithm lies nearer the heat worked out date by date than the line did in every span, and is still a little high. The
Moon's real plains cover about 17%, so the better law leaves them further off: `plains_per_gyr` (0.15) is a rule of thumb and
was not tuned to hide that. **Open miss**, logged in the fudge register (`docs/fudges/0140-surfaces-a-fudge-register/0120.md`):
the unproven part is that rate, and melt worked out from the mantle's own heat is what should replace it.

Also found: caves drew their number of passages with a copy of the Poisson draw that never went over 50 on average; they
now use the shared one, which has no such limit. Below a mean of 30 the two are the same.

## Did any world change?

Ten worlds (Mars, Moon, Io, Europa, Titan, Venus, Earth, Ganymede, Mercury, Jupiter) were asked for whole tiles, landmarks
and the ground close up, in the browser's kernel, before and after. Every number is the same but one: how much airless ground
warms by day (`swing_k`), on the Moon and Mercury, moves in its tenth digit. The old code worked the Stefan-Boltzmann
constant out from its parts; the block reads it from the data sheet, as every other block does.

Saved answers: no line of `tests/golden/contract.jsonl` moves. `areas/ground.jsonl` (three lines) and `areas/landforms.jsonl`
(one line) move in `swing_k` alone, for that reason. `reach/` gains a file for each new block.

## One airless day (28 Dec 2026)

`sse.climate.airless_day` is a locked code block over `sse_climate::airless::ground_day`: bare ground followed through its
day, heat sinking in and glowing out. It has every reader now:

| Reader | Read before | Reads now |
|---|---|---|
| A base's walls on a world with no air | the temperature that would shed the mean sunlight (288 K for the whole Moon) | the ground's mean over its days and year at the base's latitude (about 227 K). A world with one face kept to its star keeps the old figure, as nobody says which side the base is on |
| "Outside" with no air | the same | the ground at each hour. The answer is the hardest hour's; where hours differ, `by_hour` and `hour` give each, and the card follows the hour in view (Mercury: a suit at midnight, nothing at noon) |
| The daily swing that breaks rock (`swing_k`) | `sse.surface.airless_day_swing`, a straight-line estimate, held to 0.6 of the mean | how far the hottest hour stands above the day's mean, over the year, every 15 degrees of latitude, kept per world (`climate.airless_swings`). The old block is retired and the cap is only for ground under air (fudge GU3-swing-cap) |

"Outside" also counts radiation dose on every world a system is read for, with air or without. Inside a planet's radiation
belts no dose is known (fudge BM1-moon-dose), so there it still says "not counted".

The app's Moon swings 151 K at 5 degrees north, was about 77 K. The saved ground of the test fixtures' moons (Moon, Io, Europa,
Enceladus) reads 0: those fixtures have no star distance, so they keep one face to the star and have no day. The old estimate
gave such ground a swing all the same. `star_weather_tests.rs::the_ground_swings_by_the_same_day` holds the app's own Moon.

Saved answers: `areas/ground.jsonl`, `landforms.jsonl` and `living.jsonl` move, one block's `reach/` file is new, and one line
of `contract.jsonl` moves (178, the test Mars through time) from the heat law above: its 200 impacts are the same, its lava
floods go from 113 to 82 and its eruptions from 9 to 5. `areas/world-stack.jsonl` moves in the ninth digit (life's heat).

## What is left

No surface law stays in Rust. The heat an ice shell makes in itself (`life.rs::shell_heat_at`) is still read in a straight line
between its history's steps: tides make it, not radioactivity, so it does not die away by the law above.

## What starts it

`sse_physics::starts::ENGINES` has the surface engine's row: it starts when True draws a world, and its stages are the ones a
real survey says it ran (`survey_tests.rs::every_fixture_surveys` holds the two together).

## Speed

In the browser's kernel in Node, best of two runs taken turn about with the old kernel, seconds before and after, with the
formation work's faster runner:

| World | Map tiles | Landmarks | Ground close up |
|---|---|---|---|
| Mars | 4.94, 5.01 | 1.91, 1.87 | 2.16, 2.20 |
| Io | 1.51, 1.62 | 0.40, 0.41 | 0.59, 0.52 |
| Titan | 1.73, 1.76 | 0.38, 0.39 | 0.51, 0.47 |
| Venus | 2.32, 2.42 | 0.35, 0.34 | 0.79, 0.70 |

About 1% more in all (27 Dec 2026, against main at 23ca491b; the kernel was 23.15 MiB, 0.04 of it this work; 22.11 MiB joined with PR 1427 on 28 Dec). Before that runner it was 15%, and 55% for Mars close up: the search for each crater's date asks how
many craters the Moon's clock gives some 50 times a crater with only the date changing. `Law::fixed` works the rest out once
(`laws.rs`: `Fixed`), which is the thing to reach for in any loop like it.

Two repeat asks went, with no answer changed: the renewals of the ground in each span of a world's past are worked out once
for the world and not once for each crater, and the search for a crater's date stops when no number is left between its ends.
