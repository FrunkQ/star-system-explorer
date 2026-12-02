# L2-feed (plan, not built): the air box reads what life makes, not what light allows

Track LE. Written 27 Nov 2026 by "Build life's energy baseline" after L3-heat. The coordinator chose option A on 27 Nov: build F1, F2 and F3 as one set, held until Earth oxygenates honestly.

## The cause of the fast oxygen

`history::StepFluxes::by_metabolism`, which the air box reads for burial and methane, is filled from `HabitatBudget::by_metabolism`, which holds each metabolism's **energy cap**, not its production. The sunlit ocean is phosphorus-limited, so its oxygenic cap (1.16e17 g C a year on the catalogued Earth) is four times what it makes (2.9e16). Burial is 0.1% of the cap: 9.7e12 mol a year against 4.3e12 of reducing gases, so the air reaches 14% oxygen within 50 Myr. This is the register's F1 ("undocumented error, not a fudge"), and F27 already says E3's brakes were set on top of it. The biosphere already shares production correctly (`biosphere.rs`, best light metabolism only, in proportion to the caps).

## The F1 part (written, held on a branch)

- `budget::production_by_metabolism(h, bp)`: one rule, used by both the biosphere and the history's step fluxes. The soil's NPP reads production too.
- There are no new numbers.

## What it does (seed "home", correct tilt)

- After oxygen photosynthesis at 2105 Myr, the air stays near 2e-5 oxygen (1e-4 of today's) with methane near 800 ppm for about 1.8 Gyr. Burial is 2.4e12 mol a year, against reducing gases falling from 4.3e12 to 2.8e12 along the stand-in e-fold (F2), and hydrogen escape makes up the difference. It reaches 0.23% at 3950 Myr and never 1% by today. Complex cells arrive at 3965 Myr and multicellular life at 4240. There are no large bodies and no land.
- The fixture Earth never oxygenates either. Red: `feedback_tests` (oxygenates, competing sinks, golden), `soil_tests` (two), and the kernel's `catalogued_earth_grows_land_life_and_its_own_oxygen` and `life_view_carries_the_energy_ledger`. The core contract does not move.

## Why the physics cannot give today's air yet

With burial at the cited 0.1% of production, marine burial sits below the cited reducing gases (Catling and Claire 2005: 3e12) until they fall. Three missing pieces carry the real rise, all already in the register:

1. **F3, pyrite burial.** Sulfate reduction burying pyrite is about 7.8 Tmol O2 a year, about 40% of modern sources (Catling and Claire 2005). It is absent.
2. **F2, the fall of the reducing gases.** In the box it is an e-fold stand-in. In the sources it is gases growing more oxidised as the crust is oxidised by hydrogen escape (Catling et al. 2001; Claire et al. 2006, the "hydrogen hourglass"). The box books escape beyond the reducing gases as `escape_to_crust` and throws it away, so it never lowers later gases.
3. **Reducing gases by heat.** These should follow the world's heat by age (L3-heat's samples) and the heat-lost door, rather than today's heat times the e-fold.

## Options

- **A (chosen by the coordinator, 27 Nov).** Ship the planned PR now (L3-air, L3-heat, loader), saying plainly that Earth's dates still stand on F1. Then build L2-feed as F1 + F2 (escape oxidises the crust, gases follow heat) + F3 (pyrite), from the sources already read (Catling and Claire 2005, Catling et al. 2001). Numbers not yet read wait until the paper search returns on 1 Dec, and are registered as fudges until then. Hold the F1 fix on a branch until the set passes honestly.
- **B.** Ship F1 alone: not possible, it turns seven tests red, and they are not loosened.

## Built on the branch (27 Nov 2026, not pushed)

- F1: `budget::production_by_metabolism`, used by the step fluxes, the soil's NPP and the biosphere.
- F26: COPSE reloaded's burial efficiency 2.1276 exp(-0.755 r/r_pal) at every oxygen level (pack `decomposer_a`, `decomposer_b`, strength `decomposer_h`).
- F2, outgassing half: chart worlds' gases follow heat by age (`AirParams::reductant_by_myr`). The redox half (escape oxidising the crust) is still open: see "F2, the redox half" below.
- F3, the sulfur cycle (Alex, 27 Nov 11:50: "get the right systems in place for the full picture"): sulfate in the sea, pyrite and gypsum in the rocks, with COPSE's forms and the Bergman 2004 values read as code in PALEOcopse.jl (`AirParams::sulfur`, pack `life_feedback.sulfur`). Pyrite burial gives two O2 per sulfur and pyrite weathering takes them; no sulfur degassing, so the volcanic gases are not counted twice. The crust's sulfur starts as pyrite; every extensive number scales with area.
- Every air-box term is now a cited physics block (Alex, 11:51: "all physics blocks in the flow?"): `sse_atoms::oxygen`, Equations in `packs/base-physics/formulas/redox.json` and `atmosphere.json` (12 blocks, listed in `feedback::AIR_BLOCKS`), held to the box's sums by `sse-atoms` test `oxygen_blocks_match_the_air_box_sums`. The escape setting `escape_mol_yr_per_f` is gone: escape is the diffusion-limit block over the world's area.
- Sulfur checks, each seen red without its fix: `feedback_tests::sulfur_is_conserved_and_booked` (red with gypsum weathering not taken from gypsum), `pyrite_needs_oxygen_to_weather` (red with pyrite weathering not needing O2), `an_oxidising_crust_takes_oxygen_for_good` (red with no O2 per sulfur); and `the_air_box_runs_cited_blocks`.
- Checks: `budget_tests::production_shares_sum_to_production_not_caps`, `feedback_tests::burial_follows_production_not_light` (went red with the caps fed back), `feedback_tests::reducing_gases_follow_the_given_ages` (went red with the samples ignored).

Catalogued Earth, correct tilt, 8 seeds: the air oxygenates at 2710 Myr on every seed that evolves oxygen photosynthesis, whenever it came (305 to 1790 Myr). Seeds that win land reach 15.7% today; seeds b and d stay ocean-only at 2.9%; seed g never evolves oxygen photosynthesis. On seed "home": oxygen photosynthesis at 2105 Myr, about 1% oxygen from 2550 to 3050 (the long low-oxygen middle age), land at 3145, 15.7% today. All 10 kernel life tests pass.

Still red, waiting on Alex (the coordinator put it to him on 27 Nov): `feedback_tests::earth_oxygenates_through_the_balance_not_by_date` (10 to 60% today) and `competing_sinks_hold_oxygen_near_today` (15 to 30%, fire and decomposers never lower O2) on the ocean-only fixture, which reaches 4%; the feedback golden; `soil_tests::a_seed_exists_where_early_land_life_cools_the_world`. Below today's oxygen, COPSE's fire factor is 1.5 and the decomposer factor above 1, so "fire off" (0.124) and "decomposers off" (no oxygen) lower O2 even on land seeds.

## With the sulfur cycle and the blocks (27 Nov 2026, afternoon)

Catalogued Earth, correct tilt, seed "home": oxygen photosynthesis 2105 Myr, oxygenated (1% held 200 Myr) at 2725 Myr, about 0.8% O2 at 2550 and 1.4% at 3050, land at 3160, 15.6% today. Over seeds a to h: oxygenated at 2720 to 2730 Myr on every seed that wins land early enough (a, b, c, f, g), 15.2 to 15.6% today; d and h evolve oxygen photosynthesis late (3485, 3850) and stay ocean-only at 2.8%; e never does. The sulfur cycle moves the dates by about 15 Myr and today's oxygen down by 0.1 points: by today it has turned 5% of the crust's pyrite into gypsum and sulfate, a slow net sink, as expected.

The ocean-only fixture: 3.9% today (4.0% before sulfur), oxygenated near 3250 Myr. The same four tests stay red for the same reason, waiting on Alex.

## F2, the redox half (built 2 Dec 2026 from the paper, untuned)

Read from Alex's copy of Claire, Catling and Zahnle 2006 (equation pages read as images). The crust is two boxes of reductant counted as ferrous iron (eq. 25: upper 2.44e24 g above the weathering horizon, lower 1.75e25 g, 7% iron, starting at MORB's Fe3+/Fe2+ 0.111). Buried carbon reduces the upper crust; oxidative weathering and escape beyond the gases oxidise it; one conserved rock flow turns the upper crust over in 400 Myr (so the lower in 2.9 Gyr against the paper's "about 4"); metamorphic gases leave the lower crust and oxidise it. The lower crust's ΔfO2 follows eq. 27, pinned by the paper's own values (-15.8 at 0.111, -14.2 at 0.25) and its reading of today's crust as QFM, so the slope matches Sack et al.'s form without their Table 3. The Table 1 fits give χH2 and χCH4 (checked against its representative values at QFM-1, QFM and QFM+1); eqs 29-30 give the metamorphic flux with km 0.256, the untuned value (today's 1.5 Tmol a year at QFM), never the 0.34-0.43 the paper fits to 2.4 Ga. Volcanic gas is 1.5 Tmol a year at today's heat (Zahnle et al. 2006 Table 1: 0.33 to 1.6). Q is the world's heat against today's Earth. Unmet reducing gas escapes as hydrogen (diffusion-limited, lifetime about 30 kyr), which is what lets escape rust a crust. The paper's escape (eqs 9-12) is the block already in the box. Air and crust share one redox budget, held by a test.

Results (2 Dec), all thresholds untouched and waiting on Alex:

- Catalogued Earth, seed "home": oxygen photosynthesis at 2110 Myr, about 2.2% O2 by 2150 Myr (2.42 Ga ago), 3% through the middle Proterozoic, 14% once land life spreads (3050 Myr), 11.4% today. Before F2: 2725 Myr and 15.6%. The rise now follows oxygen photosynthesis within about 40 Myr, because by then the crust has rusted: so the date is life's date, not the crust's.
- Fixture Earth, 8 seeds: oxygenated on 3 (a at 2490 Myr but back to anoxic by about 3200, f at 2755 with 19.4% today, d at 4080 with 6.1%); the other 5 stay anoxic with about 215 ppm methane. The fixture burial is flat at 6.8 Tmol a year and its heat is the e-fold stand-in (Q about 10 at the start), so its crust rusts fully in the first 200 Myr; then 3 billion years of burial pack carbon back into the crust faster than metamorphism (at most 5.1 Tmol a year at Q = 1) returns it, the deep crust ends 2.5 log units below QFM, and its gases outweigh burial.
- Fudge row F2 lists what is still short: Sack Table 3, the paper's √Q left out, crust mass from the start, the fixture's heat, H2 not a gas in the box.

Fixture on real heat (2 Dec, Alex chose "Real heat first"): the fixture Earth's heat is now the shape of catalogued Earth's own thermal history (`tests/fixtures/life/earth-heat.json`, today's at 1; 3.4 times today's at the start, 2.0 at 2000 Myr, 1.46 at 3000). Escape beyond the reducing gases is no longer charged to the crust (the methane's hydrogen came from those gases, so it would be counted twice), and reductant past the lower crust's all-ferrous point is kept as reduced carbon, so the air-and-crust budget closes. Fixture, 8 seeds: oxygenated on 7 (c 1095, g 1085, h 1080, b 1700, a 1790, f 2755, d 4080 Myr; e never), but only three keep it (f 17.9%, g 13.5%, d 6.2% today); a, b, c and h lose it again within about 800 Myr and end with about 230 ppm methane. Why: at 1 to 2% O2, weathering takes back only a quarter of the 6.8 Tmol a year buried, the rest packs the crust, its metamorphic gas rises to about 6.4 Tmol a year (the untuned maximum is 5.1 Q) and outweighs burial. The crust off, the same runs reach 18 to 19% today. Catalogued Earth is unchanged (oxygen at about 2.42 Ga, 11.4% today); it keeps its oxygen partly because the kernel's heat runs about a quarter low today (Q 0.74), a known fault. The missing physics is Proterozoic weathering of old organic carbon at low oxygen; Claire et al. say their runs after the oxygen rise are not reliable.

Closing the loop (2 Dec, Alex: "fix the cause if the compute cost is not too high - otherwise tables as fallback"): the cause was cheap, so no tables. Two exits were missing. Oxidative weathering now needs old organic carbon brought up by erosion as well as oxygen (Daines, Mills and Lenton 2017: k_oxidw (pO2)^0.5 x C/C0; block `sse.redox.weatherable_carbon`), and old organic carbon leaves for the mantle by subduction (Plank and Malinverno 2026, about 2.7 Gyr for the inventory; block `sse.redox.carbon_subduction`). The upper crust turns over in 1800 Myr, Daines et al.'s erosion-against-metamorphism ratio, in place of 400. A few multiplies a step. Check `feedback_tests::old_carbon_has_a_way_out` (red with subduction off).

- Fixture Earth, 8 seeds (oxygenated at, O2 today): a 1790, 12.1%; b 1700, 11.6%; c 1055, 8.5%; d 4080, 12.1%; e never, 0.25%; f 2755, 17.2%; g 990, 8.2%; h 885, 0.47%. Seven of eight now keep their oxygen; a 1 to 3% plateau comes first, then 9 to 12% once land burial starts.
- Catalogued Earth, seed "home": oxygen at about 2050 Myr (2.5 Ga ago), 4 to 6% for about 300 Myr, 12% by 2450 Myr, 11.1% today. All kernel life tests pass.
- Still held for Alex, thresholds untouched: `earth_oxygenates_through_the_balance_not_by_date` (its 700 Myr delay: seed c oxygenates 10 Myr after oxygen photosynthesis because the crust has already rusted, as Claire et al.'s crust does); `competing_sinks_hold_oxygen_near_today` (15 to 30% band: seed a 12.1%; below today's oxygen COPSE's fire factor is 1.5 and the decomposer factor above 1, so "fire off" (9.4%) and "decomposers off" (0.09%) lower O2, which follows from the band, not a new fault); the feedback golden.
