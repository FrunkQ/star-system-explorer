# PQ9 and PQ17: rays of young craters, and lakes that fill their basins

Track PQ (picture quality of worlds). Package L5 of the 6 Dec 2026 photoreal check ("rocky faces, one batch"),
asked by Alex on 6 Dec ("Fill in the spots") through the coordinator. Built by the thread "Draw rays, caps and marks
on rocky worlds". This PR carries the two parts whose cause was in reach; the other three are diagnosed below.

## Where it started (main e1517770, Sol, level-1 tiles, all 24)

| World | What the kernel gave |
|---|---|
| Moon | maturity mean 252 of 255; 2.3% of samples fresher than 200 (only crater bowls and their continuous ejecta to 2.2 radii) |
| Mercury | mean 253; 1.3% fresher than 200 |
| Earth | lakes painted over a whole coarse wear cell: water standing up to 2,314 m above the lake's own level (the gate below) |

## PQ9: rays (SW1 part 2)

New `crates/sse-surface/src/rays.rs`. Past a crater's continuous ejecta its ejecta fly on in rays:

- How much lands falls with distance as ejecta thickness does (McGetchin, Settle and Head 1973:
  T = 0.14 R^0.74 (r/R)^-3 m), concentrated into the rays' share of the bearings.
- Where it lands thicker than the soil the eye sees mixes, the ray's soil shows; thinner, it is gardened in: the
  share showing is 1 − e^(−T/(φδ)).
- Rays are Gaussians in bearing whose total takes φ of the circle; 6 to 18 per crater, drawn from the crater's id.
- The ray soil matures with the crater's age (SW1's own rate), so rays fade by themselves. A crater counts only
  while its soil still reflects at least 2% more than mature ground at 550 nm, and only where the ground weathers
  at all (no air), so the process runs where the physical state makes it matter.
- In the tile (`atlas.rs`), bare non-ice ground mixes each ray's factors by area, oldest crater first; the
  maturity channel is the mix's at 550 nm (ln f / ln k), and `albedo` and `colour` carry the mix. The renderer's
  seam (fresh × factor^maturity) is unchanged.
- Rays are gathered per tile from the listed craters whatever the level's smallest crater (a ray system is tens of
  crater radii across), culled to those that reach the tile and by block (`near_blocks`, as craters are).

Result (all 24 level-1 tiles): Moon fresh share 2.3% to 14%, mean albedo 0.128 to 0.134; Mercury 1.3% to 11%. Seen
on the kernel's own albedo and maturity maps: rays cross highlands and maria, fade with age, gaps between arms.
Tycho-sized rays reach about 39 rim radii (traced: about 35).

Cost: the first cut added half again to an airless tile build (Moon and Mercury, 48 tiles: 12.3 s to 18.1 s). Exact
shortcuts (cosine tests before any arc cosine, the nearest arm found before one exponential, the thickness law with
its rim value kept) brought it to 13.3 s, about 8% more, with the same numbers.

Stand-ins (fudge register): `pq9-ray-share` (φ = 0.3), `pq9-ray-depth` (δ = 1 m), `pq9-ray-count` (6 to 18).

Not done: rays on icy worlds (Ganymede's and Callisto's bright rays are fresh ice through the PQ10a top layer, a
different path); the small keyed craters below the listed size throw no rays; rays carry the target's own soil
(highland rays over maria are not brighter for being highland).

## PQ17: lakes fill their basin

The wear (`wear.rs`) now keeps each cell's filled spill level (`level_m`). The atlas keeps, per plate cell, the
level of the lake in it or beside it (its four neighbours; `lake_levels`), and water lies only where the fine
ground is below it (`ground_base` takes the sample's height). So a shore follows the ground's contour; nothing is
painted over a whole cell. The wear fills basins nearly to the brim with sediment, so within a lake cell the coarse
ground is close to the level and the shore's shape comes from the fine relief, as it should.

## Gates (each seen red without its fix)

- `sol_tests::airless_ground_weathers_with_exposure_age`: more than 6% of the Moon's samples fresher than 200.
  13.2% with rays; 0.5% with rays switched off (red).
- `wear_tests::lakes_fill_their_basins_to_their_level`: every inland water sample lies below a lake level, and a
  lake cell's higher ground stays dry. With the old cell-wide rule: water at 2,314 m over a lake at 857 m (red).
- `rays::tests` (reach and fall-off, share of the bearings, nothing inside the blanket).

Goldens: core and area tiles of airless worlds and of worlds with lakes move, on purpose (re-blessed).

## Part two (second PR): Mercury's plains and Io's vents

**Mercury.** An airless world's lava plains now reflect between the highland soil row and the mare soil row by
its rock's FeO (`sse.surface.rust_iron_share`) against the FeO of the samples behind the rows (new `feo` in
base-surface `ground.airless`: highland about 5%, mare 16%; Morris et al. 1998 for Apollo 11's 16 to 18%).
`ice_ground::plains_iron_share`, `Atlas::with_plains_iron`; the world record's `ground` says `rock_feo`,
`plains_iron` and why. The Moon (rich in FeO in the block) keeps dark maria; Mercury (its iron in its core) gets
plains as bright as its highland soil. Gate in `airless_ground_weathers_with_exposure_age`: Moon plains under 0.7
of its highland soil, Mercury's over 0.9. Red with the share held at 1: Mercury plains 0.079 against 0.140.
Fudge `l5-plains-iron` (bulk FeO, no melt enrichment, no titanium, no carbon darkening).

**Io.** Io already had 103 paterae (heat-pipe landforms, material `lava`) and its heat leaves by eruption
(1.77 W/m²). New lava on an airless world now reflects as fresh rock (the sheet's `basalt-fresh`, 0.092; new
`GroundOptics::rock`) and carries no mantle (tiles' `dust` 0), and the sulphur stain keeps nothing on bare rock
(`bare_share` 0), so the vents draw as dark floors under the coat. The renderer's stain note now reads "where a
mantle lies, N% on bare rock" (it said "rock the wind sweeps bare", which is Mars's case only). Gate
`sol_tests::ios_vents_are_fresh_uncoated_lava` (lava samples: mantle 0, albedo 92): red without the change (no
mantle channel on Io at all).

Io's plume rings are not drawn: the ring sizes follow from the vents' gas speed (the `plumes.rs` sums for S2 at
magma temperature give about 1.2 km/s, a range near 760 km on flat ground against Pele's ring of about 600 km),
but what makes a ring visible is red short-chain sulphur and white SO2 frost, and the sheet has no measured
reflectance row for either (TRUE4 part 2's search list). A ring drawn in the coat's own yellow would not show.

**Io's plume colours (sheet rows, rings not drawn yet).** Two rows join the data sheet (scripts/io_rows.py):
`so2-frost`, SO2 frozen from a plume (n 1.50, Schmitt et al. 1994; clear in the visible with the 330 nm edge,
Carlson et al. 2007), which draws near white (albedo 0.96 at 100 µm grains); and `sulfur-short-chain`, the S3 and S4
a plume's S2 gas condenses as (Spencer et al. 2000; bands at 400 and 530 nm, Carlson et al. 2007 after Meyer et al.
1972), which draws deep red (red over twice green and blue). Both k tables are estimates drawn to the published band
places: fudge row `l5-io-plume-k`. Gate: renderer `test/stains.test.ts` "Io's plume colours from the sheet",
red without the rows. The rings themselves need each vent kept as a fact (its place, its plume's reach and whether it
is a sulphur-rich Pele type or an SO2 Prometheus type), which goes through the one collapse engine's record after
PR 1009 merges.

## Part two, maria that fill basins (trailer fault, 9 Dec 2026)

The trailer saw the Moon's maria as round, flat, stamped blobs. The kernel's own map showed two causes, both fixed here.

**Vents anywhere.** PQ7 drew each lava unit's vent at a random place, so a unit that landed on level highland
flooded a disc. Dense basalt magma reaches the surface mostly where the crust is thinnest, in the floors of old
basins (Head and Wilson 1992; Wieczorek et al. 2001). The kernel has no crust thickness map yet, so a unit now
draws a few places (`volcanism.vent_tries`, 8 in base-surface) and takes the lowest on the broad ground and the
older large craters: floods fill basins and follow their shape. Fudge row `l5-vent-lowest-of` names the real
physics (crust thickness from formation, a magma column test). With real heights (PR 1023) the same rule finds
the real basins. Gate: `impacts_tests.rs` `lava_surfaces_at_low_ground` (tilted ground: mean plains height near
zero with one try, well below with eight).

**One tone for every mare.** Every mare reflected the one mature high-titanium soil (10084). Maria differ mostly by
their ilmenite (Lucey et al. 2000), which the kernel does not carry per unit, so each unit takes a tone from its own
id within the measured span: 10084 (0.0572 at 550 nm) to the mature low-titanium soil 15041 (0.0651, new sheet row
`lunar-soil-mature-mare-low-ti`, read from RELAB 15041Kdata.txt). Fudge row `l5-mare-unit-tone`. Gate: sol_tests
`airless_ground_weathers_with_exposure_age`, mature maria's 5th to 95th percentile albedo differ by over 5%; red
with the tone held at zero.

**The streak at the top of the globe** (frame 2.png) is one of the young craters' rays, drawn as a single smooth
wedge that widens with distance (a Gaussian in bearing), where real rays are thin filaments. The ray shape is
reworked with the wind streaks in the next package. The mantle edge (a hard line) is not changed here.

## Part three: rays as filaments, wind marks round craters, floor sand (10 Dec 2026)

**Rays as filaments.** A young crater's ray was one smooth wedge widening with distance (the Moon "streak" in the
trailer). Real rays are braids of thin filaments of near-constant width (Shoemaker 1962; Oberbeck 1975). Each arm now
carries a phase and is braided across its width with filaments a fifth of the rim radius wide (`FILAMENT_RIMS`),
box-filtered by the sample spacing so a coarse level shows the arm's mean share and a fine level the filaments.
Fudge `pq9-ray-filaments`. Gate: `rays_are_filaments_that_keep_their_width` (red with the braid removed).

**Wind marks round craters (any world with air and loose dust).** The dust mantle was a 2-degree grid read at a
point, so Mars's descent tiles below about level 5 were one flat value (0.300 mantled or 0.092 swept). New
`streaks.rs`: a crater shelters its lee for four diameters (wind halved, `LEE_SHELTER`) and scours its flanks (30%
more, `FLANK_SCOUR`), downwind by the climate's own surface wind (easterly or westerly by latitude); the mantle reads
the local lifting ratio r·w³ (saltation flux goes as u*³, White 1979), so bright and dark tails form behind craters
as on Mars (Greeley et al. 1974; Thomas et al. 1981). Nothing is placed by Mars's observed positions. Small band
craters are gathered over a wider cell neighbourhood (`impacts::neighbourhood_within`) so deep tiles see the
streaks of craters outside them. Fudge `l5-streak-shape`.

**Floor sand.** Crater floors trap the sand the wind moves; most dark patches on Mars at 10 to 100 km are such
dune fields, mostly downwind on the floor (Hayward et al. 2007; Pike 1977 for floor size). Share = 1 − e^(−r/0.5)
of the lifting ratio inside half the rim radius, drawn as the ground's own fresh rock and lowering dust. New tile
byte channel `sand` (kept, packed in adopt.rs `PACKED_CHANNELS` and ui-contract globe.ts) for "Build ground
materials and rocks" to read as rippled sand. Fudge `l5-sand-trap`.

Measured (Sol's Mars, `resolved_system` tiles_only, level 7, about 40 km tiles): every probed tile now varies
(face 2 albedo 0.199 to 0.300, face 3 0.196 to 0.300, face 5 0.092 to 0.300) where each was one value; the probe
takes 52 s against 48 s. Core contract unchanged; area goldens ground and landforms and surface-cover re-blessed
(Mars ground points now carry dust and ripples where the mantle reaches them).

## Diagnosed, not built here

**Mars's cap.** Ice on a dry world's ground is set by one rule, annual-mean temperature under `cold_trap_k` 165 K
(base-surface), which holds poleward of about 69°: 6.5% of the ground, where the real residual caps are under 1%.
At a date the air's seasonal frost (W8) adds to it. The cause is that the climate's seasons are worked out on bare
ground's albedo with no frost buffering: at the pole 265 K at midsummer and 99 K at midwinter, below CO2's frost
point. An honest cap needs the ice's own balance (its albedo and latent heat in summer, the CO2 frost floor in
winter) and a vapour stability test (Mellon and Jakosky 1993: ice lasts where the year's mean saturation vapour
density at its surface is under the air's). That is climate work, not a constant to move. Tried on paper in part
two and not built: put on today's seasons, the ice's own radiative temperature at the pole in summer is about
245 K (265 K scaled by the ice's albedo), where water ice sublimes metres a year, so the test would remove the cap
altogether. The real residual cap holds near 205 K because sublimation cools it and the summer air above it is
moist, and Mars's winter pole sits at CO2's frost point (148 K), not 99 K. Both are the climate's seasonal energy
balance (frost latent heat and thermal inertia), which belongs to the climate track; the cap follows once that
is right.

Io's vents and Mercury's plains are built in part two above.

## Part four: Io's vents as kept facts and their plume rings (10 Dec 2026)

**Vents from the heat erupted, any world.** New `sse-surface/src/vents.rs`. A world's active vents are drawn from the
heat its interior loses through erupted lava at the date (`CoreStep::heat_erupted` over the whole surface; Io's
1.77 W/m² is about 7.4e13 W). A world that conducts its heat (the Moon now, Mars) has none. Vents sit in cells of a
256-a-side cube-face grid (the key `[face, i, j]`), each with a power from one truncated power law (1e10 to 1e13 W,
N(>P) ∝ P^-0.5), taken while they bring the sum nearer the budget (it closes within 1% on Io). Everything a vent
is comes from its own place hash (salt `VENT`), so it does not depend on what was looked at first.

**What its gas does.** On a sulphurous world (dry rock, the sulphur stain's test) a vent degasses at the vent like
Pele with chance P / (P + 2e13 W): about 1.0 km/s, plume about 330 km, ring about 660 km out on Io. One in 25 of the
others boils SO2 frost like Prometheus where the ground is under 130 K: about 0.5 km/s, about 70 km, ring about
145 km out (McEwen and Soderblom 1983 for both types). The rest are quiet. Height is R v² / (v_esc² − v²) and the ring
lies at the longest range on a sphere, 2R asin(ν / (2 − ν)), ν = v²R/GM. A thick air stifles a plume: the gas flies
only where its ram pressure, spreading over a hemisphere, beats the air's pressure at every height (worst at two
scale heights); a bar of air stops every plume, Io's nanobar stops none.

**Floors.** An active patera floor radiates its power at 300 W/m² (Loki), radius √(P/πF): new lava, uncoated, in the
tiles (material `lava`, age 0, so PR 1092's fresh-rock and no-mantle rules apply).

**Kept facts (level `vent`).** Row in `packs/base-surface/levels.json` as agreed 9 Dec with "Build the one collapse
engine": parent `body`, child `feature:vent@<face>.<i>.<j>`, place32 salt `VENT`, stock expected `heat` (claims in
MW, tolerance 0.05), one plug-in `surface.vents.heat` (registered in kernel `levels.rs`), facts `vent.power`,
`vent.plume_height`, `vent.ring_radius`, `vent.patera_radius` (SI, no units in names), `vent.kind` (`pele`,
`prometheus`, `quiet`) and `feature.kind` `vent`. `keep_thing` on a vent address draws the world's Orbit atlas, finds
the vent at that key and writes one record (a look never keeps one; name, visit, scan, edit do). The kernel reads
kept vents back from the record (`adopt::kept_vents` into `SurveyOptions.kept_vents`) and the atlas draws them in
place of the draw at their key, or where the draw no longer makes one. `survey_surface` answers `vents` (budget,
drawn, each vent, why).

**Rings.** Two new tile byte channels, `plume_s` (red short-chain sulphur under Pele-type rings) and `plume_so2`
(SO2 frost under Prometheus-type rings), each 1 − Π(1 − deposit) over the vents that reach the sample, on bare
ground that is not new lava. The deposit is a ring at the fall-back radius (Gaussian, 0.12 of the radius wide) over a
fill of 0.3 inside. Listed in `PACKED_CHANNELS` (kernel adopt.rs, ui-contract globe.ts) and the ground-up-close
design. Two new stains, `plume-sulphur` (sheet row `sulfur-short-chain`) and `plume-frost` (`so2-frost`), carry
`channel`, so the renderer lays each by the sample's own channel value and after the world's coat (they are the
newest layer). The note reads "plume sulphur N% in rings round its vents".

Gates: `vents_tests` (Io-like budget closes within 1%, plume heights and rings in the published ranges, no vents
without erupted heat, a bar of air stifles every plume, a wet world lays no rings, warm ground no Prometheus types,
kept records read back); `sol_tests::ios_vents_are_kept_facts_and_lay_plume_rings` (Sol's Io has vents of both
kinds, both rings on its tiles, none on the Moon, `keep_thing` by name writes one `vent` record and a look is
refused, the harness's closure and order of looking on the real path, the kept record is read back by the next
survey); renderer `stains.test.ts` "Io's plume rings" (red without the channel read: 10 pass, 1 fail).

Fudges: `l5-vent-powers`, `l5-vent-kinds`, `l5-vent-life`, `l5-plume-ring-shape`, `l5-vent-floor`.

Open, said plainly: a kept vent is drawn whatever the date (the atlas is filed on a thousand-year grain and a vent's
life is years), so a vent kept long ago still shows its ring until the atlas reads lives against the date; a record's
life line is written only when the keep has a date. The ring shows at full strength from the day the vent starts and
does not fade (red sulphur relaxes to yellow over months to years, Carlson et al. 2007). Vents are placed uniformly
over the sphere, where Io's persistent hot spots favour low latitudes and its outbursts 40 to 65 degrees (de Kleer and
de Pater 2016): the tidal heating pattern would place them. The vent facts are new names for the fact registry.
Not seen in True or on a real GPU.

Goldens: core `contract.jsonl` line 161 (a survey of Earth now lists its active vents, quiet ones under its water,
and their new-lava floors), area goldens ground and landforms. Core lane after PR 1141 (coordinator, 10 Dec 23:52).
