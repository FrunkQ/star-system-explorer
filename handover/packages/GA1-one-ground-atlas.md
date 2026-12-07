# GA1: one ground atlas per world

Track GA (ground atlas). Speed audit `sse4/audits/slow-work-2026-12-06.md` (project files), item 5, "Next" part, and
correctness faults 1 and 3; architecture review "one job, many systems". Agreed by Alex in his "Yes to all" of 6 Dec
2026 18:56 UTC (audit question 3: one atlas per world, moving surface goldens once and changing what the register
lists), to start once the tile store (KR2d, PR 1028) landed. Thread "Build one ground atlas per world".

## What was wrong

Each world's ground was worked out up to three times, by the same chain with different inputs:

- the **globe** (`resolved_system` tiles) read an Orbit atlas built without the orbit's wobble (no ice ages, so
  glaciers never cut its valleys) and with every crater and landform under two coarse cells thrown away;
- the **quick survey** (every screen's `survey_surface`, `read_ground_character`, `survey_caves`, `plan_descent`)
  ran the whole chain again at the exact date, with ice ages, with every feature, on 32 samples a tile;
- the **weather** ran the Orbit plate history a third time to find land and coasts by latitude.

So the same tile key gave two different grounds; the register named 1,116 craters on Mars while the globe drew 194;
and the ground character was read on 32-sample tiles that the Land screen (256 samples) threw away, so every site
fell back to the site-wide roughness (found by GU4, PR 1010).

## What it does

- **`surface.atlas`** (`sse_surface::kept::GroundAtlas`, record `AtlasAsk`): a world's one ground. The record is the
  stack's settings, the detail level, the world, its seed, the date snapped to the atlas's thousand years and the
  options its system gives. The GM's names and renames are not in it (they change the register, never the ground).
  It replaces `surface.orbit_atlas` and `surface.survey`. Its work is `survey::ground(s, level, ...)`: one chain.
- **One record builder in the kernel**: `adopt::ground_opts` fills the options from the world's system (measured
  air, star distance, fresh ice, belt and plasma, orbit track and moons); the globe's tiles (`orbit_ground`), the
  stains and every ground read (`survey::resolve`) use it, so they name the same atlas. `adopt::ground_of` is the
  one way the kernel asks for a world's ground.
- **`surface.register`** (`FeatureRegister`, record `RegisterAsk`): the feature register is a reading of the atlas,
  named by the atlas's key, with the GM's names and renames. `Survey` no longer carries a register;
  `survey::register_of` reads one.
- **`surface.plates`** (`Plates`, record `PlatesAsk`: plate settings, envelope, seed, date): the plate run is kept
  on its own; the atlas's chain and the weather's land and coasts (`climate::land_extra`, stage `climate.land`) read
  the same kept run. A refined (Survey level) chain reads the Orbit run's land from it too.
- **Every feature is kept at every level**: the Orbit level no longer drops craters and landforms under two coarse
  cells. What the register names is what the tiles draw.
- **The landform reader cuts its floor tiles from the store** (`GroundWorld::of_kept`, `TileAsk::cut`), so the
  landforms, the ground character and the tiles read one set of tiles. `TileAsk::of_atlas` is gone.
- **Quick is the Orbit level, not a different sampling**: the 32-samples-a-tile quick setting is gone; the ground
  character, caves and descents read the globe's own 256-sample tiles.
- The refined **Survey level** stays as the level a full `survey_surface` asks for by name (S16); no screen reads
  it. It goes through the same stage and the same register reading.

## Goldens moved (once, on purpose)

- `tests/golden/contract.jsonl`: six lines, the quick `survey_surface` of the Earth fixture (its tile is now 256
  samples, about 2.6 MB more JSON) and of Kestrel's body 2, two `plan_descent` (Titan, Moon) and two
  `survey_caves` (Moon). Cause: the quick read is now the globe's atlas (snapped date, `shell:orbit@` address, so
  keyed draws below the floor move too).
- `tests/golden/areas/ground.jsonl` and `areas/landforms.jsonl`: the same cause (256-sample floor tiles, the
  globe's address in the landform seed).
- Nothing else in the workspace moved.

## Speed (native release, Sol, store on, measured 7 Dec 2026)

| ask, in order | main (before) | this package |
|---|---|---|
| Mars globe, six level-0 tiles | 973 ms | 2,136 ms |
| then Mars quick survey | 1,369 ms | 893 ms (register only; the atlas is reused) |
| then four ground character tiles | 135 ms (32 samples, thrown away by Land) | 1,312 ms (256 samples, used) |
| Earth globe / survey / character | 713 / 439 / 94 ms | 940 / 651 / 1,029 ms |
| Moon globe / survey / character | 628 / 202 / 108 ms | 774 / 772 / 1,351 ms |

Where the Mars globe's time goes now: climate with ice ages 0.9 s (the quick survey paid this before, the globe did
not), the rest of the chain 0.4 s, the six tiles with every crater stamped about 0.9 s. A second ask of anything is
free (store). Honest summary: the work done for a world is now done once and agrees everywhere, but a first visit
to one world costs more than the old first globe alone, because the globe now carries the ice ages and the small
craters, and the register and ground character now read 256-sample tiles. Candidates if this matters (not done
here): the register reading a coarser globe than the tiles (`features.level` reads tiles at `tile_samples`), the
ground character per sample (about 5 µs), crater stamping per tile.

## Checks

- `kept_tests::every_reader_reads_one_atlas_per_world`: the globe's tiles, the quick survey, the ground character
  and the caves of Mars work out one atlas (`surface.atlas` misses 1), the surveyed tile and the drawn tile are the
  same tile (hash and samples), and Earth's weather reuses the atlas's plate run. Seen red with the survey building
  its own options (two atlases), and with the weather running its own plates.
- `detail_tests::the_orbit_atlas_keeps_every_crater_the_register_names`: Mars's Orbit atlas holds more than 100
  craters under two coarse cells (absolute). Seen red with the old filter put back (0 of 198).
- `keep_on_equals_keep_off` now requires `surface.atlas` and `surface.register` to be reused, byte for byte the same
  off, on and checking.
