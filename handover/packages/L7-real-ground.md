# L7 Real ground for Solar System worlds

Thread "Use real ground for Solar System worlds" (6 Dec 2026, photoreal audit package L7). Alex: real NASA heights
and IAU names, "Pack things up for the kernel to load", "Save space"; Earth as the test of our generated detail.

## What it does
- **Heights as pack data.** `packs/base-sol/ground/<world>-L<n>.srg`, one file per world per atlas level, on the
  kernel's own cube-sphere tile grid (256 samples, 1-sample border). Each level is stored as its residual against
  the parent spread by an integer 9-3-3-1 rule, in whole steps of `max(1, spacing/1000)` m, zig-zag, two byte
  planes, zlib. Decoding is exact in Python and Rust; `ground.json` lists each world's files, source, datum and the
  sum of every decoded height per level (a test checks them). Packer: `scripts/build-real-ground.py`.
- **Loaded only when touched.** `crates/sse-builtin/on-demand.txt`: native builds compile the files in, the wasm
  build holds only their paths. `sse_builtin::bytes` records a miss; the worker fetches the wanted files
  (content-hashed by `scripts/build-builtin.mjs`) and asks again. Nothing answers from missing data: survey ops
  answer `needs_files`, tiles are refused one by one. Kernel wasm unchanged in size by the data.
- **One height source.** A body fact `surface.heights` (base-sol, `build-base-sol.py` `HEIGHTS`) names the map.
  The atlas reads it at the asked level, capped at the finest held (Catmull-Rom); the climate's land, cover,
  snow, floods, landing and every tile read the same atlas. A GM clears `surface.heights` (empty text) to go back
  to generated ground. Tags: `measured:<source>`, and finer than the map `fill:generated-below-<m>m`.
- **Generated features only below what the map resolves.** Craters, shields, plains, landform rows and stamps are
  drawn only when smaller than `resolved_km = nyquist x max(finest spacing, data spacing)` (`Atlas::fills`):
  Mars about 42 km, the Moon 21 km, Earth 78 km with L1 shipped.
- **IAU names.** `packs/base-sol/ground/names-<world>.json` from the Gazetteer of Planetary Nomenclature
  (adopted names only, `scripts/build-iau-names.py`): register features `iau@<number>`, kind = descriptor term.
  Generated register features stay only below `resolved_km`. Renames go through the one `rename` op.

## Sizes (shipped, L0 + L1)
Mars 0.34 + 0.98 MB, Moon 0.48 + 1.67, Mercury 0.44 + 1.42, Venus 0.27 + 0.79, Earth 0.30 + 0.94; names
Mars 2055, Moon 9087, Mercury 621, Venus 1985 features. About 8.2 MB in all, fetched per world on first use.
Deeper levels (measured 6 Dec): Mars to 650 m ~320 MB, Moon to 167 m ~1.3 GB, Mercury to 468 m ~240 MB, Venus all
18 MB. They wait on the storage question (status file).

## Sources and licences
MOLA MEGDR 463 m (Smith 2001), LRO LOLA 118 m (Smith 2010), MESSENGER 665 m (Becker 2016), Magellan 4641 m
(Ford and Pettengill 1992): USGS Astrogeology mosaics, public domain. Earth: AWS Terrain Tiles zoom 4 (ETOPO1 and
GMTED2010 at that zoom, public domain; other zooms mix licences, see tilezen joerd attribution). IAU names: WGPSN
Gazetteer (public). Citations in `packs/base-sol/pack.json` and `handover/citations/papers/`.

## Earth test: does our generated detail look familiar? (Alex 15:42)
Compared the kernel's Earth at level 9 (76 m) with SRTM (Terrain Tiles zoom 12) at Everest, Mont Blanc, the
Colorado Rockies and central Kansas. Shots: project files `sse4/handover-screens/L7-screens/` (views from the south
and south-west towards Everest, and hillshades; each shows real 76 m, the kernel today, and a 610 m detail pack
plus the kernel's fill).
- **Before:** the fill used the world-wide sketch relief and came out 20 to 60 times too smooth; the map's 19.5 km
  samples drew faceted blobs.
- **Rule now (fudge L7-fill):** each fill octave as tall as 4 x the map's local slope x its wavelength, level above
  a 3 km corner, skipping octaves the map already carries, folded into crests on steep ground. Against what the map
  misses, every band from 305 m to 19.5 km lands within 0.3 to 1.4 times real at all four places (first fit; the
  later slope-variation rule with gain 5.5 lands within 0.4 to 1.2). Test `fill_is_as_rough_as_the_map_is_steep`.
- **Looks right:** mountain roughness, plains smooth, ridgelines from the fold; with a 610 m detail pack the
  Everest massif's silhouette comes back and the view reads as the Khumbu.
- **Looks wrong:** from the map alone there is no dominant summit (the 19.5 km map smooths Everest to about 7 km);
  the fill is blobby and directionless from above, with no dendritic valleys and no flat glacier floors.
  Fix in the ground-character rules: carve the fill's valleys along the drainage the map already gives (GU3c's
  routing), widen valley floors where ice sat; detail tiles fix the summit.

## Other worlds: fill and craters fitted to their own finer data (6 Dec, after CI)
CI's landing walk found real Mars plains (IAU planitia, now offered as plains landmarks) all "bad ground": 73 to 120 m
rough over 2 km, where MOLA gives 2.8 to 5.5 m. Two causes, both fixed at the cause:
- **Generated craters everywhere.** Every generated crater below what the map holds was kept, at the generated world's
  ages. Now a keyed draw keeps the share the place's measured roughness allows against the world's roughest ground
  (fudge L7-craters): young plains keep few, highlands all.
- **Earth's fill gain on Mars and the Moon.** Their small-scale ground is far smoother than their crater-made map
  slopes suggest. The fill now reads slope *variation* (an even tilt hides nothing) and each world with finer data
  carries its own gain (`fill_gain`): Mars 0.5 (2 km roughness within 0.65 to 0.95 of MOLA at Utopia, Isidis, Arabia),
  Moon 0.1 (1.5 to 1.9 times LOLA in maria and highlands), Mercury 0.1 (assumed Moon-like; its 665 m map is too
  coarse to check at 2 km), Venus unfitted. Test `utopia_planitia_is_smooth_enough_to_land_on` (2.0 m; red at 73 m).
- IAU descriptor terms map to the register's own kinds where one fits (`kinds` in ground.json: planitia to plains,
  mons to peak, tholus and patera to shield, satellite feature to crater), the term kept in the feature's cause.

## Findings the real map exposed (not loosened, reported)
- Earth's winter sea freezes at 50 to 58 N with real geography (no ocean heat transport) and polar-desert snow is
  thin on some Arctic coast: `snow_and_frost_follow_the_date` now runs with Earth's heights cleared.
- The Moon's real craters carry no age, so Tycho is as mature as the maria: `airless_ground_weathers_with_exposure_age`
  runs with the Moon's heights cleared.
- Earth's rivers, lakes and rock types still come from the plate history, not the real map.
- Earth's map repeats its edge row beyond 85.05 degrees (fudge L7-poles); Mercury and Venus datum offsets (L7-datum).
- Bicubic reads and slope blocks clamp at tile edges (a faint seam is possible across faces at L1).

## Part 2a (10 Dec): rough real mountains below the floor, real maria, sea words
Live check at Everest on the RTX 4070 (10 Dec): Land drew a flat tilted slab with straight edges, and spoke of waves.
- **Slab.** Below the kernel's 76 m floor the baked ground roughened with the material's own bumps (about 0.5 m), then
  capped at 5% of the spacing (3.8 m), so each 76 m facet read as a plane. Now `GroundWorld::character_at` keeps the
  floor roughness at least the L7 fill's own (`Atlas::fill_rms_at`, the same rule the heights use): Everest 10.7 m,
  Kansas stays 0.29 m (the material's). Tiles and point reads both use it; the reasons say "L7 fill". The renderer's
  first-bump cap is now a quarter of the spacing (a steepness bound). Test `real_mountains_stay_rough_below_the_floor`
  (red at 0.51 m without it). Still owed: slope damping (renderer) softens bumps on faces over 30 degrees; carved
  valleys (fill lacks drainage).
- **Real maria.** Generated plains the map resolves are dropped, so the real Moon and Mercury had no basalt. ground.json
  `lava_plains` per world: IAU plains units (circles of the Gazetteer diameter) where the map is smooth (fudge
  L7-plains). Moon 17% of the surface, Mercury 20%. Test `real_maria_are_lava_rock` (Imbrium dark basalt, southern
  highlands not, Borealis basalt but not dark); `airless_ground_weathers_with_exposure_age` keeps Mercury's map now
  (the Moon's stays off for crater ages). The names file is loaded with the heights for worlds with `lava_plains`.
- **Sea words.** The weather report is for the latitude band; Land now shows waves, tide and the moving-sea frames only
  when its near or far patch holds water or hydrocarbon cover (`patchHasSea`).
- No golden moved (core or area).

## Part 3 (13 Dec): Everest detail patch (L7b, first cut)
Earth's globe stops at 19.5 km, so Everest's summit read about 6.5 km and the trailer's Everest shot showed no
mountain. Alex chose (13 Dec 17:35) "Yes, a small Everest patch".
- **Sparse detail levels.** A world's entry may name `detail_files`: levels finer than the globe holding only the tiles
  that meet one round area, each still stored against its parent (SRG1 unchanged). `Measured::top_at(d)` is the finest
  level holding a direction inside the area; the globe's top elsewhere. The fill below the data starts at the local
  top (`Atlas::measured_height_from`, `fill_rms_at`, the tile's fill tag).
- **No edge.** `detail_area` (centre, inner 35 km, outer 60 km): inside the inner radius the patch alone, past the outer
  the globe alone, a smooth step blend of the two (each with its own fill) between. The packer packs every tile that
  meets the outer radius, so the patch never runs out inside it.
- **Data.** AWS Terrain Tiles zoom 11 GeoTIFF (SRTM 3 arc-second here, public domain), 156 tiles, averaged to each
  level's spacing and sampled on the kernel's grid; parents decoded from the shipped globe files so prediction is exact.
  Levels 2 to 7: 1, 1, 2, 4, 4, 6 tiles, 585 KiB; highest sample 8,656 m at 305 m (8,849 m peak averaged over a cell).
  Loaded with Earth's globe (now 1.8 MB): per-place loading would let kept results depend on what was fetched first,
  so it waits for the R2 detail tiles' own design.
- Tests: `earths_detail_patch_holds_everest` (patch 8.5 to 8.9 km at the summit, globe under 7 km, weight 1 at the
  summit, 0 at Lhasa and Kansas, between in the ring), `everest_stands_at_its_real_height` (305 m tile peaks over
  8,500 m; red at 6.5 km without the files), the decode totals check covers detail levels.
- Known: generated features sized against the globe's resolution (`fills`, about 39 km) still stack on the patch's
  real ground (they would be dropped down to the patch's own 0.6 km there).

## Part 4 (15 Dec): Earth's ice sheets
Earth's heights (Terrain Tiles, ETOPO1 bedrock) put Greenland at -27 to 1,400 m at 73 N and much of Antarctica below
sea level, so the climate made 40 to 56% of the 82.5 and 87.5 S bands sea (coordinator 10 Dec, ocean currents test).
- **Ice map.** `earth-ice-L0/L1.srg`: NOAA ETOPO 2022 (60 arc-second) ice surface minus bedrock, averaged to 4
  arc-minutes and packed on the kernel's grid on Alex's PC (NOAA is closed to cloud sessions); 47 KB. Cells whose ice
  surface lay below sea level (the two grids disagreeing about the sea floor) were set to none (86,316 cells).
- **Ground.** `Measured::height` is the bedrock plus grounded ice; `bed_height`, `ice_m`, `grounded_ice_m` and
  `ice_floats` read them apart. Grounded ice 20 m or thicker is ice cover (`MEASURED_ICE_COVER_M`).
- **Where ice floats.** The weight rule (ice 917 over sea water 1,028 kg/m3) grounded the middle of the Ross shelf:
  the heights' sea floor (ETOPO1) and the ice map's (ETOPO 2022) differ by tens of metres there, and the shelf's
  margin is only a few. So the shelves come from measured outlines: Natural Earth 1:10m Antarctic ice shelves (public
  domain), each sample's share per mille in `earth-shelf-L0/L1.srg` (10 KB, `build-real-ground.py` on a 0.02 degree
  raster); ice floats where over half the sample is shelf. The weight rule stays for a world with ice but no outlines.
- Test `earths_ice_sheets_stand_on_its_bedrock`: Summit ice over 2,500 m on bedrock under 1,500 m, surface 2.9 to
  3.5 km; Dome A over 3.5 km; Vostok grounded over 3 km; Byrd grounded on rock below sea level; Ross floats with sea
  beneath; Sahara no ice; 80 to 90 S 88% land by area (bedrock alone 54%), the rest the Ross and Filchner-Ronne shelves.
  Red without the ice files (Summit at its bedrock) and without the shelf files (Ross grounded).
- Not modelled (Alex asked 11 Dec): the ice's weight pressing the bedrock down and its rebound, and melt adding to the
  sea; the ice is a fixed measured fact.

## Part 5 (28 Dec): the Moon and Mercury at their real heights (L7d)
Alex, 28 Dec 10:43, of the Apollo 15 lander on a 28 degree slope: "better make sure it does not land on a slope like that unless it did!"
- **Cause.** USGS stores the LOLA 118 m and MESSENGER 665 m maps in half metres (the file's own scale, 0.5). The packer took the
  numbers for metres, so from 6 Dec every height and slope on both worlds was doubled: the Moon ran from -17.1 to 21.0 km. MOLA, Magellan
  and Earth's maps are in whole metres and were right.
- **Fix.** `build-real-ground.py` and `build-real-detail.py` read each file's own scale and offset. Both globes rebuilt from the same source
  files (the old heights are twice the new ones to within one stored step). Moon -8.5 to 10.5 km (LOLA -9.1 to 10.8), Mercury -5.6 to 4.1.
- **Test.** `every_globe_spans_its_published_heights` holds all five globes' highest and lowest points to the published ones. Red on the
  doubled maps. No golden moved.

What was tuned while the heights were doubled, looked for and **not changed**:
- `fill_gain` of the Moon and Mercury (0.1 each, L7-fill) and the crater share (L7-craters). Measured against the source maps away from any
  patch, roughness about a plane at 83 m and 150 m spacing, over 2 km (Moon) and 10 km (Mercury): the maria come out 0.3 times real, highlands
  0.35 to 5.5 times, Mercury 4 to 6 times. The rough ones are generated craters, which do not follow the map's heights, so they were too rough before
  as well. Both want fitting again.
- The lava plains' and the crater share's thresholds are shares of the world's own roughest ground, so doubling cancels out: unchanged.
- No relief, shading or landing setting names the Moon's or Mercury's heights. Pictures and films of both made before this show relief twice as
  tall.

## Part 6 (28 Dec): measured ground at the six Apollo sites (L7e)
- **Patches.** Levels 2 to 7 (83 m) from USGS's merged LOLA and Kaguya map (SLDEM2015, 59 m; Barker et al. 2016, public domain): 20 km round
  Tranquility, the Ocean of Storms, Fra Mauro and Descartes, 30 km round Hadley and Taurus-Littrow for their mountains. 36 files, 3.4 MB, each site's
  read only when ground there is asked for; nothing in the kernel file. `build-real-detail.py` now also takes one simple cylindrical map, by
  path or address, and reads only the part it needs.
- **Nothing invented on top of a patch.** Generated features were sized against the globe's 21 km (78 km on Earth) even inside a patch, so made-up
  craters sat on real ground. `Atlas::fills_at` asks what the map resolves where the feature reaches; Everest and the launch coasts gain too. The
  crater share and lava plains read the globe's own slopes inside a patch, as the figures they are compared with do.
- **Result** (`apollo_landed_on_ground_as_level_as_it_was`): 1 to 5 degrees at each lander, within 2.5 of the source map. Red without the
  patches.
- Falcon really leaned about 11 degrees, one foot on a small crater's rim: smaller than any of these maps show, so it stands nearly level.

## No false islands (28 Dec 2026, fudge L7-shore)
Seen from Kennedy, thin bright strips stood in the haze above the sea. They were taken for far land under too little air;
land and sea get the same air, and its tables match the exact march to three figures. The strips were land that is not
there. The fill's height follows how much the map's slope varies over 8 x 8 samples (156 km on Earth), so the Florida
shelf, 20 to 40 m deep beside a steep edge, got relief taller than it is deep. The far ground is read at level 5 (1.2 km),
where the fill counts; at level 3 the same sea was clear. `kept_ashore` now holds the fill to the map's own side of the
sea on any measured world with one. Mountains, deep sea and dry worlds are untouched. Coasts away from a detail patch are
smoother than before. Tests: `generated_relief_makes_no_islands_in_a_shallow_sea` (red without it),
`relief_is_held_to_its_side_of_the_sea_without_a_step`. Pictures: project files `sse4/handover-screens/L7-shore-screens/`.

## Part 7 (28 Dec): craters of the ground's own age, worn by the impacts that fell (L7f)
Part 5 left the Moon's and Mercury's small ground to be fitted again. Nothing was fitted: two laws were wrong and one crater population
was counted twice. Compared with LOLA (118 m), MESSENGER (665 m) and MOLA (463 m) in 79 random and chosen places, as roughness about a
plane in windows of 0.7 to 340 km.
- **Old craters were nearly fresh.** Impacts stir loose ground downhill, and the kernel wore every crater at today's rate for all its
  life. Four billion years ago the rate was hundreds of times higher. `crept_m2` counts the impacts since the crater formed instead
  (fudge L7-stirring). **This law is every world's, not only the measured ones.** It is the block `sse.crater.creep_done`; how long
  ago a crater must be made to be a ghost is asked of it too.
- **Craters did not know the ground's age.** One share thinned all sizes alike. A crater is now kept if it is younger than its ground, so
  young plains lack big craters and keep small ones (fudge L7-craters).
- **Big craters on smooth plains.** One two or more map samples across (11 km on the Moon) would show in the map, so the map's smoothness
  now rules it out.

Generated over real roughness (geometric mean), before and after:

| Ground | Window | Before | After |
|---|---|---|---|
| Moon, roughest highlands | 1.3 km / 5 km / 21 km | 2.1 / 1.8 / 1.3 | 1.2 / 1.0 / 1.1 |
| Moon, other highlands | 1.3 km / 5 km / 21 km | 1.2 / 1.5 / 1.4 | 0.7 / 0.75 / 1.0 |
| Moon, maria | 1.3 km / 5 km / 21 km | 0.2 / 0.6 / 1.4 | 0.2 / 0.5 / 1.2 |
| Mercury, middling ground | 7.5 km / 30 km / 120 km | 3.8 / 2.2 / 1.3 | 1.5 / 1.6 / 1.2 |
| Mercury, roughest (3 places) | 7.5 km / 30 km / 120 km | 9.6 / 3.6 / 2.1 | 3.2 / 2.6 / 1.9 |
| Mars, plains | 5 km / 21 km / 83 km | 0.9 / 2.4 / 2.5 | 0.4 / 0.65 / 0.9 |
| Mars, roughest (3 places) | 5 km / 21 km / 83 km | 8.4 / 4.7 / 1.4 | 3.0 / 2.9 / 1.1 |

- **Left.** The maria are still too smooth below about 5 km: 0.2 to 0.4 m where LOLA has 1 to 2 m over 1.3 km (some of that is LOLA's own
  noise). It is not small craters: a steeper size law (3.54) changed nothing. The fill follows the map's slope, which says little about a
  mare's ridges and flows. Mars's highlands are still about 3 times too rough in the smallest windows. Mercury's
  figures below some tens of kilometres are no test: shaded, its 665 m map shows almost no small craters, so it is blurred there.
- **Seen, not touched.** Shaded, the highlands' fill is a maze of square corners: `ridge` folds value noise into crests on steep ground, as
  water carves them, and the Moon has none. It was there before; fewer craters leave it plainer.
- Pictures (before, after, real): project files `sse4/handover-screens/L7f-screens/`.
- **Tests** (`crater_ground_tests.rs`): `old_highlands_are_as_rough_as_the_real_moon` (red at 1.67 with creep at today's rate),
  `a_mare_holds_no_crater_older_than_its_lava` (red with one share for every size),
  `no_crater_the_map_would_show_stands_on_a_mare` (red when the lava's date alone chooses).

## Part 8 (28 Dec): worn pits where impacts shaped the ground (L7g)
Finer than its map, every real world was filled in the way water carves land: noise as tall as the map is steep, folded into crests on steep
ground. On the Moon that drew a maze of square corners on the highlands and left the maria bare. The world's own history now chooses.
- **Impacts** where no water ever ran, the air lets craters that size through and the crust was never renewed (`pitted_share`): the Moon,
  Mercury, and Mars as the kernel has it. The fill is worn pits in every octave (`worn_pits`), as tall as the ground is full of craters that
  size (block `sse.crater.pit_height`). The map's roughness dates the ground, as it already does for the drawn craters, and no ground is younger
  than the world's lava plains.
- **Water** where it ran: Earth's fill is unchanged. Venus (thick air, renewed crust) keeps the old noise but is no longer folded.
- **One number is fitted**: pits stand 0.005 of their width tall on full ground, set to LOLA on the Moon (fudge L7-fill).

Generated over real roughness (geometric mean), before and after:

| Ground | Window | Before | After |
|---|---|---|---|
| Moon, maria | 0.7 km / 1.3 km / 2.7 km | 0.20 / 0.25 / 0.34 | 1.15 / 1.05 / 1.03 |
| Moon, roughest highlands | 0.7 km / 1.3 km / 2.7 km | 1.67 / 1.27 / 0.99 | 1.16 / 0.85 / 0.76 |
| Moon, other highlands | 0.7 km / 1.3 km / 2.7 km | 1.01 / 0.81 / 0.73 | 0.77 / 0.57 / 0.54 |
| Mars, smooth ground | 5 km / 10 km / 21 km | 0.43 / 0.56 / 0.65 | 0.65 / 0.63 / 0.64 |
| Mars, middling ground | 5 km / 10 km / 21 km | 0.91 / 1.31 / 1.58 | 1.28 / 1.42 / 1.49 |
| Mars, roughest (3 places) | 5 km / 10 km / 21 km | 2.96 / 3.65 / 2.86 | 2.99 / 3.44 / 2.86 |

- **How far to trust it.** The usual miss on the Moon falls from 2.7 and 2.5 times to 1.8 and 1.5 on two halves of its places, but all of them
  were in view when the number was set. Mars was not used: its miss goes from 2.3 and 1.9 to 2.1 and 1.9, little better. LOLA's own noise is part
  of the maria's roughness below about 1 km, so the maria may now be slightly too rough there.
- **The Valles Marineris walls** (five places looked at only afterwards) go from 5.0, 3.2 and 1.5 times real over 5, 10 and 21 km to 2.3, 2.0 and
  1.2. Being less steep, they hold about half as many small landforms (17 to 9 within 1.5 km at 14 S 59 W; seven places off the walls keep
  theirs). `small_landforms_are_their_keys_from_any_window` reads there, so its two windows are now 1.5 and 3 km instead of 0.6 and 1.5; it
  still asks for five landforms and the same keys.
- **Did one cause explain the rest?** The maria, yes. Mars's roughest highlands, no: without the drawn craters they are 0.9 to 1.3 times real, so
  the excess is the drawn craters, too fresh or too many. The kernel has no wet era for Mars (`WaterHistory::steady` with today's
  sea, none), so nothing but dry creep and thin wind wears them. Not touched.
- **Left.** The Moon's middling highlands are about half as rough as real over 1 to 3 km: real highlands are nearly alike whatever the
  map's slope, and the square of the map's roughness makes them too young.
- **Cost.** 77 tiles of the Moon and their bare heights: 24 s before, 30 s after, on the cloud machine.
- Pictures (before, after, real): project files `sse4/handover-screens/L7g-screens/`.
- **Tests** (`crater_ground_tests.rs`), each red with the old fill: `maria_are_as_rough_as_the_real_moon` (0.15 times real),
  `dry_ground_is_not_folded_into_crests` (creases 113, now 3 to 5; smooth random ground is 3), `a_worlds_history_chooses_its_fill`.
- No saved answer moved: the kernel's examples do not read this ground. The epoch note is there because the Moon, Mercury, Mars and Venus do change.

## Part 9 (28 Dec): craters' outer slopes, and no ring round large ones (L7h)
A crater's outer slope was a bell cut off at 2.2 radii, where it still stood a seventieth of the rim: 10 m on a rim of 750 m, a thin bright ring
in low sun. It was also far too broad. `profiles::crater` now falls as the cube of the distance (O'Brien and Byrne 2022, 10.3847/PSJ/ac9130) and
eases to level ground at 2.2 radii, with no step and no kink. What is ours and not the paper's is in the fudge register, L7-apron.

Share of the rim's height left, in crater radii from the centre. Real: the middle of 17 lunar craters 18 to 132 km across on LOLA's 118 m map
(Copernicus, Tycho, Aristarchus, Kepler, Langrenus, Theophilus, Eratosthenes, Bullialdus, Aristillus, Timocharis, Euler, Lambert, Pytheas,
Diophantus, Harpalus, Jackson, King), each bearing measured from its own rim, level ground taken at 2.3 to 2.5 radii.

| | 1.1 | 1.2 | 1.3 | 1.5 | 1.8 | 2.0 | Usual miss |
|---|---|---|---|---|---|---|---|
| Real | 0.77 | 0.59 | 0.44 | 0.19 | 0.07 | 0.04 | |
| Bell, before | 0.97 | 0.89 | 0.76 | 0.47 | 0.15 | 0.05 | 0.19 |
| Now | 0.85 | 0.64 | 0.48 | 0.28 | 0.11 | 0.03 | 0.05 |

- **Every cratered world moves, generated ones too.** Where many large craters overlap, ground drops by up to about 2.3 km in the saved answers
  (2.1 km on the generated Moon at 0 N 0 E). Traced on the generated Mars at 10 N 30 E: eight craters' outer slopes overlap there, up to 4,100 km across,
  and together stand 4.0 km high where they stood 5.8. The steps alone were 0.19 km of that; the rest is the slope having been too broad.
- **Apollo.** The ground under the six landers does not move (to 0.1 m, nor within 250 m of them). The most any place on their tiles moves is 4.3 m,
  on Apollo 16's, and 0.3 m on Apollo 11's; the other four tiles are the same.
- **Roughness** (the method of part 8): no band on the Moon moves by more than 0.05 of the real figure. Mars's roughest places go from 2.99, 3.44
  and 2.86 times real to 2.87, 3.34 and 2.68, so the fault there stays open.
- Goldens moved: contract.jsonl lines 161, 173, 177, 178; 18 area lines (ground, groundworks, landforms, launch, living); surface-cover,
  surface-impacts. Some generated names change.
- Tests (`impacts_tests.rs`): `a_craters_apron_ends_without_a_step` (red with the bare bell), `a_craters_outer_slope_falls_as_real_ones_do` (red
  with the bell), `a_craters_crest_is_no_sharper_than_its_allowance`. Pictures: project files `sse4/handover-screens/L7h-screens/`.

## Part 10: the same ground, read faster (no answer moved)

Naming a world's landscape read a globe of whole tiles and used only their heights and covers. It no longer works out their light, dust, stains and
hash (`Atlas::build_covers`, on `Layers::lies`, the first half of `Layers::sample`). A grid's neighbours inside a cube face are counted along the row;
only cells on a face's edge are still found by direction. Ground and landform contract areas in node, one thread: 48.6 s to about 42.5 s.
What is left is spread thin: craters, noise, the climate's grids. Tests: `covers_alone_are_the_tiles_own`, `a_cells_neighbours_are_the_ones_beside_it`.
