# EV2: the westerlies' own strength, sea temperature by place, and air weighed by its gases (30 and 31 Dec 2026)

Thread "Bring back green on Earth", after EV1. Coordinator, 30 Dec: one PR, the too-strong westerlies first, at their
source. Alex's standing limits: each world's own values for any liquid, never tuned to Earth's maps, no big slowdown.

## The westerlies

The surface wind was the wind aloft with one drag factor, so it peaked at the storms' own wind scale. Now storms carry
eastward spin across each belt's edges (`sse.climate.eddy_push`) and the ground takes it out (`sse.climate.wind_against_drag`),
over the world's mean ground with the sea roughened by its waves. No belt blows harder at the ground than aloft. What
carries air and vapour (air masses, moisture, rain) reads the wind aloft, not the ground's.

| m/s | before | after | measured (ERA5, 2001 to 2010) |
|---|---|---|---|
| steady westerlies, Earth | 10.4 | 6.3 | |
| steady trades, Earth | 6.2 | 4.0 | |
| over the sea, 48 degrees | 13.4 | 10.9 | 8.8 north, 10.3 south |
| over the sea, trades | 8.2 | 6.9 | 6.8 to 6.9 |
| over the sea, equator | 5.6 | 4.9 | 5.2 to 5.5 |
| steady westerlies, Mars | 11.2 | 9.0 | |

The stress on the sea halves (0.12 N/m², measured about 0.13), so `gyre_contrast_share` goes from 0.06 to 0.12 for the
same heat carried by gyres as before (row OC1-gyre-contrast-share).

## The sea by place

`crates/sse-surface/src/sea_by_place.rs` solves sea and air together, season by season, on the 2 degree grid:

- the gyres and overturning as before, and the drift the wind drives in the top water (`sse.climate.turning_push`);
- water rising where that drift parts, cold where the warm layer is thin (`sse.ocean.warm_layer_slope`, `.cold_water_share`);
- air that takes the warmth of the ground below and carries it on, losing some to space (`sse.surface.air_lost_to_space`);
- a sea that does not follow warm air all the way, because air that is not full of vapour keeps drying it
  (`sse.ocean.air_warmth_followed`);
- last season's warmth, kept. Each belt's mean stays the climate's, so no energy is made.

Match with real seas (ERA5, 1990 to 2019, east to west differences, year mean; correlation, and error in K):

| | before | after |
|---|---|---|
| under 15 degrees | -0.12, 1.46 | 0.30, 1.38 |
| 15 to 40 | 0.23, 1.67 | 0.26, 1.65 |
| over 40 | 0.28, 2.08 | 0.40, 1.99 |
| all | 0.23, 1.77 | 0.33, 1.71 |

A modest gain. The west Pacific is now warmer than the east by 1.5 K (really 4.5; before, by nothing). Cold eastern coasts
stay far too mild (row EV2-no-place-winds).

## A world's air, weighed by its own gases

Found by the thread that builds Hail Mary's sampling chain, 31 Dec. `Air::guess` picked an air by pressure and warmth, and its
weight and heat capacity were used even where the world's own gases are known: Adrian, 91% carbon dioxide, counted as
Earth's air at 29 g a mole. `Air::of` now weighs the gases the caller or the record gives (sheet molar masses, heat capacity
at the ground's warmth); the guess is left for worlds that say nothing. Four places read it: the climate's conditions, how
fast air cools with height, the survey, and the air a ship meets (`ship_at_world`). Taken here so the stored answers are
recorded once. Check: `stated_gases_weigh_the_air` (fails with the mix left out).

## Tried and dropped

- Winds raised by warm land and sea (Lindzen and Nigam 1987): better cold coasts, but wind and sea fed each other and never
  settled.
- Without `air_warmth_followed` the sum looked good (0.32) only because it was stopped early; run to its end it fell to 0.20.
- Carrying the place's sea ashore to the land's own temperature: no change at the 68 stations.

## Time

0.13 s for real-heights Earth in an optimised build, where the whole survey takes about 2 s. It takes the place of an older
sum. The answer is within 0.1 K (rms) of one run for five years to a much finer tolerance.

## Checks

- Stations: swing error 8.6 K (was 9.1), coasts 5.1 (5.5), 30 to 45 N 6.5 (6.8). Inland from 60 N January 16.8 (18.7),
  July 5.2 (4.3) where the limit was 5.0. Alex, 30 Dec: "Yes, allow 5.3 for now"
  (cmsg_01GfHXPYo5jriztTyorb19BHXPCi5H6zdizA3CnpaC5z9L). January's limit tightens from 19.0 to 17.5.
- Omaha's swing is 5.5 K too small (3.4), where the limit was 5.0. Alex, 30 Dec: "Yes, allow 5.6 for now"
  (cmsg_01GfHXPYo5jriztTyorb19BHKasKGnQ2teh3kezBGTsKk6). North America swings too little and inner Asia too much: a guess at
  the cause is that no mountain range holds the Pacific's air back.
- New: `storms_and_drag_set_the_belts_wind`, `the_easterlies_pile_warm_water_in_the_west` (fails with the drift taken out),
  `a_row_of_air_is_in_balance_all_the_way_round`, and a range for the storm belts' sea wind.
- Two checks see a little less relief on the reworn Earth and take a wider sample, limits kept: `the_land_keeps_its_mean_height`
  (90,000 places, was 60,000) and `testing_the_draw_first_keeps_the_same_stamps` (12 places, was 10). `climate_zones_and_extremes`
  works out a latitude as the engine does, to the last bit.
- `neighbours_and_levels_agree` looked for seams with one limit, 24 parts in 255 across a tile's edge, and tripped on a smooth
  hillside (steps of 26, 30, 20). It now holds the step over an edge to within 8 of the steps beside it (4 is the most met).

## Bare land's tones

A cell keeps a dust mantle where its winds lift less than the land's mean. The old westerlies did most of the lifting, so
the rest of the land counted as calm and mantled. With their own strength the trade-wind deserts lift their share, and
Earth's bare land is 30 per cent mantled, was 49. The drawing keeps a copy of that mean (`LAND_AS_IT_LIES` in
`ground-optics.ts`, fudge FE2-land-tones), so Earth's bare land came out at 0.242 against the kernel's albedo of 0.285.
The copy is measured again: wetness 0.38 (was 0.35), mantle 0.30 (was 0.5). It is still Earth's mean for every living
world; a world's own mean on its record would end that. The check's limit is unchanged.

## Adrian's check reads its whole face

Adrian's air (91 per cent carbon dioxide) was counted as Earth's by its pressure; now its gases weigh it. How much green
Taumoeba it holds is the pack's own and does not move, but the day's weather does, and brown gaps lie in the middle of the
globe today. The browser check read a square half the globe's height (green over red 1.16, limit 1.2); it now reads the
largest square inside the globe (1.25), with the same limit. Alex said yes on a card, 31 Dec 2026 12:08 UTC.

## Stored answers

Recorded once, on top of the coast and seam mends (PR 1538). Only Earth, Mars and Titan move; no star, system or galaxy does.
Earth and Titan by their winds, seas and rain; Mars by its slower ground wind (dust, dunes and streaks).

- `contract.jsonl`: 5 lines (161, 280, 282, 283, 287), all ground or weather.
- Areas `ground` (4), `groundworks` (1), `landforms` (6), `light` (1), `living` (3), `place-weather` (5), `sound` (2).
- `surface-cover.json`, `surface-wear.json`, `weather.json`, `weather-aerosols.json`, `weather-storms.json`, `weather-swap.json`.
- `reach/G/`: one new line for each of the seven new blocks.
