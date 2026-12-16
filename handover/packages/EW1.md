# EW1: east-west differences in the climate (with EW0, the near-ground wind)

Thread "Add east-west differences to climate" (opened 15 Dec 2026), branch `claude/project-thread-2w6f5s`. Track status `handover/status/east-west-climate.md`.

## Why
Alex, 15 Dec: the ice edge "looks far too even"; "currents worked out with ice there - same as a wall"; "no longditude yet? Planned at least simply to have rain shadows and sea deserts". 14:18 "go for it" on: warm water crossing each basin and running up its far side, ice no wall to the currents, and land by longitude (rain shadows, dry coasts by cold seas, monsoon if cheap). 14:50: sea-ice edges are "soft", each stretch with its own variability. The coordinator also asked for the current lines to stop at coasts (the PR 1194 map drew them across Central America, the Horn of Africa and Antarctica) and for the soft edge to reach imported and generated worlds, not only Earth.

Measured on main (78b4a323), real-heights Earth: the March northern ice edge sat at 51 to 52 N at every longitude; Norway's coast -15 C in March, the Gulf of Alaska -7, Labrador -7.5.

## EW0: the near-ground wind (`crates/sse-climate/src/circulation.rs`, `wind.rs`)
- The prevailing wind carried an unsourced 0.4 on the eddy wind. Gone: `Circulation::surface_k` is the W10 drag balance (`wind::surface_scale`) run once on the circulation's own pattern, and the balance now uses each band's own ground: land's roughness by its land share, the sea's from its waves (Charnock 1955). The easterlies square the surface torque against the westerlies (fudge EW0-easterly-torque).
- Earth: trades -6 m/s, westerlies 10 m/s at 48 degrees, stress 0.25 N/m2 there.
- The stress doubled, so OC1's fitted `gyre_contrast_share` was refitted 0.2 to 0.06 to the same Trenberth and Caron target (row OC1-gyre-contrast-share, which names the real fault: the intergyre shape).
- Mars's peak band wind rose to 12.6 m/s; Alex raised its check from 12 to 15 m/s (card, 15 Dec 16:27).

## EW1
1. **Overturning** (`ocean.rs` `overturning`, `Gyres::place_sinks`). The wind's Ekman transport out of a ring of open sea (a strip with deep sea in every longitude sector, `Conditions::open_by_lat` from `sse-surface` `deep_strips`: Drake Passage) cannot be returned across a coast that is not there (Toggweiler and Samuels 1995), so half of it (fudge EW1-overturning-share) runs to the far hemisphere and sinks in its most poleward deep band whose sea stays mostly open through the winter (the climate's own half-ice point), counting the heat the arriving water gives up there, re-placed each spin-up year (fudge EW1-sink-open-water). A first rule (open over the year) let Sol's generated Earth sink under winter ice at 72 N, warming its coast bare of snow while its sea stayed frozen (sol_tests snow_and_frost_follow_the_date, 18 % bare); "open all winter" without the water's heat held Earth's sink at 52 N and froze the Nordic seas. Real-heights Earth: 15.5 Sv sinking at 67.5 N; ocean heat 1.74 PW at 15 N, 1.07 at 45 N (Trenberth and Caron: about 1.5 to 2 near 20 N).
2. **The water under ice.** The currents carry the water, never below its freezing point, not the ice's surface (`ebm::cycle_two`): ice is no wall.
3. **Each place's sea** (`sse-surface` `ocean_cover::sea_field`). Per season, on the layers' 2 degree grid: Sverdrup gyres closed by Stommel boundary layers, the overturning carried up the gyre's poleward side, relaxation to the band's water at the sea's exchange, eddies. Linear, so one answer however solved; Gauss-Seidel from the last season's field to 0.02 K. `Layers.current` is now centi-kelvin per season; `Climate::sea_place` takes the anomaly in kelvin. Replaces OC1's boundary-weight grid. Real-heights Earth, year means: Gulf Stream at 39 N +2.9 K against the Canary side -0.4; Labrador Sea at 57 N -1.9 against Rockall +2.6. Survey of Earth 0.5 s (main 0.4 s).
4. **Broken ice edge** (`Layers::sea_ice_here`), every world with a sea: sea below freezing is covered in proportion, all of it at the climate's ice-edge width, floes and leads on a fixed pattern about 100 km across (fudge EW1-soft-ice-edge).
5. **Current lines stop at land** (`ocean_cover::at_sea`): a line breaks where a step between its points would cross land on the grid.
6. **Rain by place** (`cover.rs` `layers`): the air's moisture is marched downwind round each band. Over the sea it takes up what the sea's own temperature gives (Clausius-Clapeyron; fudge EW1-moisture-pickup); over land it rains out over `inland_km`, less what wet ground gives back (`recycle_share` 0.4, van der Ent et al. 2010; fudge EW1-recycling); a climb above any ground crossed since the sea wrings out a share of the water (block `sse.surface.orographic_rainout`, Roe 2005) that falls on that windward slope, and ground below that top lies in the lee; the air never dries below the old far-reach floor e^(-reach_km / inland_km). A first version dried windward slopes as the air climbed, which left high Arctic ground on Sol's generated Earth with almost no snow. Earth: Great Basin 0.14 of 0.16 at its cell (the middle of its cells about a quarter), Atacama 0.05 of 0.13, Seattle 0.77 of 0.36.
7. **Blocks.** Two laws moved into editable blocks: `sse.surface.orographic_rainout` (its height was `cover.barrier_m` in the surface pack) and `sse.ocean.overturning_sink_warming`. The map-wide solves (sea field, rain march, sink march, Charnock fixed point, the per-sample ice share) are owed to package RB2 (project file `sse4/designs/SSE4-physics-debt-and-repeat-blocks.md`).
8. **Weather steering.** Storms are steered by the circulation's free-air wind (`sse-weather` `circulation::steering_wind`, the pattern wind) in place of the surface wind times 2.5, which only undid EW0's removed 0.4.

## Results, real-heights Earth (March unless said)
- Ice edge 58 to 62 N and uneven (main 51 to 52 everywhere); the North Pacific open to about 56 N, Labrador iced to 58 N, a ragged marginal zone. September: Arctic ice from about 78 N.
- Norway's coast -7.6 C (main -15), Labrador -1.5 (main -7.5), Gulf of Alaska -0.3 (main -7), mid North Atlantic at 50 N +5.1.

## Tried and left out
- **Sea ice as stored heat** (enthalpy, Wagner and Eisenman 2015): opened the Nordic seas to 70 N but melted the whole Arctic every September, because the climate puts all of the polar summer's top-of-air surplus into melting once the surface is pinned at freezing. Patch kept in project files `sse4/patches/EW1/ew1-with-enthalpy-ice.patch`.
- **Winter mixing** (an energy-conserving two-layer sea): its 500 m layer needs 20 or more model years to settle (the climate spins up 6) and adds 1 to 3 K once settled. Patch `sse4/patches/EW1/two-layer-winter-mixing-wip.patch`.
- **Monsoon**: needs the season's winds to turn; not cheap.

## Honest gaps
- Norway still freezes in March (real about +2 C): the place temperature mixes in the land column by the air's land share, and at 66 N the band's wind is easterly, so Norway's air comes over Scandinavia. Earth's North Atlantic westerlies reach 65 to 70 N; the zonal mean wind stops them at 62.
- The Southern Ocean's September ice edge sits at 52 S everywhere (real 55 to 60 S).
- The North Pacific gyres carry little (Kuroshio +0.3 K): the refitted gyre share is small; only the overturning's corridor is strong.
- Amazon and Congo are far drier than their bands (no convergence or monsoon).
- Climate zones (PR 1194) still read the band; they should read each place's sea and rain once that PR is in.

## Checks
New, real-heights Earth (`sse-surface` `ocean_cover_tests.rs`), each seen to fail with its fix removed: the cold coast against the far side; a ragged winter edge with floes and leads; current lines at sea (without the fix they crossed South Africa, northern Australia and Florida); a rain shadow (old rule: Great Basin 0.65 of its band).
Found on the way: `sol_tests` snow_and_frost_follow_the_date and the Mars frost test read their dates 13.8 Gyr before Sol's present (resolved_system returns no at_s, and the fallback was 2026 Julian years), so every quarter drew the same season; the fallback is now `clock::present_s` (the same one-line change rides the NAV one-ephemeris PR with a guarding test).
Loosened with Alex's yes (15 Dec): the Mars wind check 12 to 15 m/s (EW0's near-ground wind); the drawn cold-current line 2 K to 1.5 K (the line now reads the per-place sea field, -1.86 K off the coldest coast).
Goldens re-blessed on purpose, because the near-ground wind, the per-place sea and ice, the overturning and the rain march change every world with air and sea: core contract 7 lines (one survey, six worlds); areas climate 1, ground 7, landforms 6, light 1; surface cover and wear (ice-cap share 15 to 14 on the fixture); weather, storms, swap and aerosols (storms steered by the pattern wind). New blocks add two reach records (`tests/golden/reach/G/`) and two rows of `block-contracts.txt`.
