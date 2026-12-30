# SE1 and L7m: seasons by the air that reaches a place, and real low coasts (30 Dec 2026)

Thread "Bring back green on Earth". Alex, 29 Dec, on the map after RN1: "what is the white stripe acrsoss the us and why
is most of russian white and siberia north green?" The coordinator asked for a general cause and a table against real
monthly temperatures, and for the low coasts in the same turn of the core lane.

## SE1: why the seasons were wrong

The stripe was snow. At 35 N the coldest month was -12 C between bands of +7 (34 N) and +3 (40 N), at one height.
Four causes, none of them Earth's alone:

1. **Sea air came ashore only with the steady wind.** That wind passes through nothing between two belts (near 35 and
   60 degrees on Earth), so the ground there forgot the sea. Storms stir air every way. The share of land air is now
   solved on the globe, `c + (E - W) dc/dx - E W lap c = ground` (`sse-surface/src/air_mass.rs`), with the storms' own
   spreading from the climate's heat transport (`sse.climate.air_stirring`) and the reach each way in
   `sse.surface.air_mass_reach` 2.0.0.
2. **Land took more of the sea's warmth than air can carry.** The coupling grew with the count of coasts, held only by a
   cap of 50. It is now the ground's own exchange with the air times the share of that air still the sea's
   (`sse.climate.sea_air_inland`, `sse.climate.land_sea_coupling`). The settings `max_coupling_w_m2_k` and
   `column_wind_ratio` are gone.
3. **A frozen sea kept the heat store of open water.** Its ice now goes cold (`sse.climate.frozen_sea_capacity`): the
   North Pole is -25 C in winter on real Earth, where it stayed near -11.
4. **Currents on a very long year.** A step of Titan's climate is 224 days, longer than its small seas need to even out.
   The old tie hid that the currents overran. `Gyres::heat_over` walks such a step in shorter ones. Earth's step is one.

Tried and dropped: shutting the land off from a frozen sea (small Arctic islands then swing by 200 K), and other forms of
`continental_swing` (no better).

## Measured at 68 weather stations

NOAA's daily records (GHCN), monthly means of 1991 to 2020, `tests/fixtures/weather/stations.txt`; errors are root mean
squares, C.

| | swing, before | swing, after | months, before | months, after |
|---|---|---|---|---|
| all 68 | 14.2 | 9.1 | 7.7 | 6.2 |
| coasts (26) | 10.5 | 5.5 | 6.9 | 5.3 |
| inland (42) | 16.0 | 10.8 | 8.2 | 6.7 |
| 60 to 75 N (11) | 16.1 | 14.1 | 9.9 | 9.4 |
| 45 to 60 N (17) | 11.7 | 10.8 | 6.6 | 5.9 |
| 30 to 45 N (20) | 18.2 | 6.8 | 8.0 | 4.3 |
| 15 to 30 N (7) | 13.9 | 7.4 | 7.8 | 7.1 |
| 0 to 15 N (3) | 6.9 | 5.8 | 4.8 | 4.4 |
| 0 to 15 S (2) | 2.4 | 1.6 | 2.5 | 2.7 |
| 15 to 30 S (2) | 6.2 | 3.8 | 8.0 | 7.4 |
| 30 to 45 S (5) | 6.9 | 2.7 | 6.7 | 5.1 |
| south of 45 S (1) | 2.3 | 0.0 | 8.4 | 6.8 |

Towns, before, after and real:

| | January | July |
|---|---|---|
| Oklahoma City | 3.8 after, 3.9 real | 27.6 after, 28.1 real |
| Nashville | 6.0 after, 4.0 real | 27.6 after, 26.8 real |
| Fairbanks | -26.6, -9.0, real -22.4 | 28.1, 10.3, real 17.1 |
| Yellowknife | -25.9, -12.3, real -25.4 | 29.1, 14.7, real 17.3 |
| Yakutsk | -27.4, -19.2, real -36.9 | 32.8, 23.9, real 19.5 |
| Verkhoyansk | -18.6, -13.8, real -44.6 | 15.3, 12.4, real 16.6 |
| Novosibirsk | -11.4, -20.7, real -17.1 | 23.4, 32.6, real 19.3 |

**What got worse.** Inland winters from 60 to 75 N: the January error grows from 14.8 to 18.7 C. Those places stood on a
second stripe near 60 N, which made their winters cold by accident. Inland July from 45 to 60 N grows from 7.1 to 8.5.
Two faults that were always there now show: every sea at one latitude has one temperature (fudge SE1-one-sea-per-band),
and there is no pool of cold air on the ground nor heat spent on evaporation over land (SE1-no-cold-pool). The first is
the next package to do, then the still winter air. The station test holds the miss at its present size.

Ice keeps: Greenland's and Antarctica's ice balance stays positive on 87 and 98 of 100 places (92 and 100 before). Low
shores in the high Arctic now melt bare in summer, as Svalbard's and Ellesmere Island's do.

**Rain on land** moves with the seasons: summer's rising air now goes to 13 N (was 10), so more rain reaches the Sahel and
the desert's south, and storms carry more in winter. Against NOAA's GPCP v2.3 (2005, 2008 and 2010, land north of 60 S)
the correlation of roots goes from 0.48 to 0.51 and their error from 0.39 to 0.37. Year's rain, m, before, after, real:
Sahel (13 N 10 E) 0.41, 0.58, 0.54; Nagpur 0.26, 0.32, 1.30; Sahara (23 N 10 E) 0.07, 0.10, 0.05; Egypt 0.10, 0.13, 0.00.
Deserts are a little wetter, for the reason RN1 logged: no dry air sinks by longitude. Tried and dropped: letting air over
land hold what the land's own temperature allows (error 0.38, Sahara 0.13). Later step: the page's rain figure is the
whole band's, not the place's own.

**Open: the storm belts' rain.** `sse-weather`'s `earth_has_three_cells_and_belts_in_the_right_places` asks for more rain
at 47.5 N than at 27.5 N. It is now 0.70 m against 0.73 on that fixture: the subtropics are right (real 0.70), the storm
belt was too dry before too (real 0.92). Cause: evaporation has one exchange speed for all belts (fudge
`climate.moisture.exchange_m_s`). A trial with each belt's own wind mends it (0.93) but dries the calm belts, which need
gusts from rising air: a package of its own. Tried and dropped: evaporation on the heat a sea lets go in winter (no
wetter storm belts). Alex chose "Yes, allow it and log it", 30 Dec 2026
02:43 UTC (cmsg_01GfHXPYo5jriztTyorb19BH9j8YKnDrPtQ2A2L46Um7kk): the check asks for 0.9 of the subtropics' rain.

## L7m: low coasts

Earth's 19.5 km heights are kept in steps of 19 m, so ground under about 10 m was stored as sea level itself and the
generated detail drowned half of it: the Everglades, the great deltas, Holland. Two small layers (`scripts/build-real-coast.py`)
now go beside them: `earth-coast-L0/L1.srg`, what to add to a stored height near the sea, in 1 m steps, with the side
settled by the outline of Natural Earth's 1:10m land (public domain) and the height by the AWS Terrain Tiles already used;
and `earth-water-L0/L1.srg`, the level the sea stands or would stand at. Size: 89 KB, loaded on demand; the kernel holds
none of it. The heights stay heights, so another sea level still moves the coast.

| real places | wrong before | wrong after |
|---|---|---|
| 400 low land points, under water | 57 | 5 |
| 400 low land points by a shore, under water | 66 | 12 |
| 400 land points below sea level, under water | 269 | 6 |
| 400 shallow sea points, dry | 42 | 5 |
| 400 sea points by a shore, dry | 106 | 21 |

The Caspian stands at -29 m. The Dead Sea's shore, the Volga lowland, Qattara, Lake Eyre and the Salton trough are low
and dry. Left: Death Valley's floor is narrower than a 19.5 km cell, so it stands at +11 m, not -86; a quarter of the
points around Amsterdam are wet, partly real water.

## Checks whose expectation moved

Alex chose "Yes, change the four checks" on the card, 30 Dec 2026 00:50 UTC (cmsg_01GfHXPYo5jriztTyorb19BHD3MUob6Rz3AEPpTzAALLNj).

- `forcing_tests::the_tilt_cycle_writes_one_glacial_advance_per_cycle`, `earths_ice_edge_follows_tilt_and_precession`,
  and the ice cap in `water_tests::earths_wettest_and_driest_bands_rank_as_observed` ask at 1,000 m, not at sea level.
- `wear_tests::rivers_glaciers_and_dunes_read_the_one_climates_water_and_wind`: ice on more than 0.85 of polar land (was
  0.9; it is 0.897).

Three more: Alex chose "Yes, move the three limits" on the card, 30 Dec 2026 01:34 UTC (cmsg_01GfHXPYo5jriztTyorb19BHX6seR8FneN2eH11RiQ63jP):

- `the_real_earth_grows_where_it_should` and `a_world_set_to_jungle_is_read_as_one`: the middle of the Sahara below 0.2
  covered (was 0.12; it is 0.19, real under 0.05), Nagpur below 0.8 (was 0.7; it is 0.78, nearer its real rain).
- `earth_zones_sit_near_the_real_koppen_map`: ice cap over 0.93 of land south of 70 S (was 0.95; it is 0.94).

`land_sea_tests` now give Earth its real count of coasts, where they gave one continent to a band; the observed ranges
they check are the same. `cover_tests::air_off_a_continent_carries_its_land_downwind` moved to `air_mass.rs`.

New, each seen to fail without the fix: `seasons_swing_as_measured_inland_and_on_coasts`,
`winters_get_colder_northward_across_a_continent`, `real_low_land_stays_dry`, `land_below_the_sea_is_low_and_dry`.
Also new: three in `air_mass.rs` and three in `land_sea_tests.rs`.

## Stored answers

Recorded once, with the ring currents (OC3) and on top of the lakes and coasts (PR 1475) and the companions' gas (AM6).
Moved: `contract.jsonl`, areas ground, groundworks, landforms, light, living, place-weather and sound, surface-cover,
surface-wear, weather, weather-swap and weather-storms (every world with air, land and sea: new seasons, and with them
rain, ice, plants and wear; Earth: its low coasts too). Six new blocks in the reach report, one gone
(`sse.surface.air_memory`).
