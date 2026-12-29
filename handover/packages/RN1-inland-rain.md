# RN1: rain that reaches inland (28 Dec 2026)

Threads "Build vegetation" (25 Dec, a first try, held) and "Bring back green on Earth" (28 Dec). Alex, 28 Dec: "we
getting the green everglades here?" and "likely a climate engine issue... there is not much green on earth climate in
recent models - ask coordinator to work our why and resolve".

## Why there was so little green

The plants are right and the drawing is right; the land got too little rain. Given NOAA's own measured rain (GPCP,
2003 to 2012), the same plant sums find 99% of the green ground NOAA's satellites see (VIIRS leaf area, 2015) and every
forest. Given the climate's rain they found 66% and 31%: the land got 0.42 m a year, where the real land gets 0.9.
It was no slip of the last few days: the climate of 25 Dec (42c66557), when plants were first drawn, gives the same
rain to the last figure.

Two faults in `sse-climate/src/ebm.rs::moisture`, and one in the march over land:

1. **The water's heat was counted twice.** The balance's D is fitted to all the heat the air moves, per degree of
   temperature. The rain sum put the same D on temperature and moisture together (Siler, Roe and Armour 2018 fit a
   smaller number for that). New block `sse.climate.moist_spread` gives the share of D that belongs to both together.
2. **Each band's air was as damp as its own share of sea.** Neighbouring bands with more or less land then differed by
   steps no wind would leave, and gave their water away over them: 0.03 m a year at 57.5 N beside 1.58 at 52.5 N. The
   air is now as damp as the world's sea allows, by the same rule the evaporation keeps.
3. **Sea air moved one way only**, downwind along each band, so a coast upwind of its sea was dry.

## What it does now

`sse-surface/src/rain.rs` solves for the water in the air over every cell of the two degree grid, for four parts of
the year. Every law is a block:

| Block | What it says |
|---|---|
| `sse.surface.column_water` | how much water a column of air holds, less over high ground |
| `sse.surface.sea_fills_air` | how fast a sea fills the air over it, by its own temperature |
| `sse.surface.vapour_wind` | the wind at the height the vapour rides |
| `sse.climate.water_carry` | how fast the overturning winds carry water, and storms stir it |
| `sse.surface.rain_by_fullness` | how rain falls off as the air dries |
| `sse.surface.climb_over`, `sse.surface.orographic_rainout` | what falls on a slope |

The belts of wind follow the season's rising air, and air that crosses the equator to reach it turns the other way.
The land gives rain back by Fu's rule, on its own rain and sunlight. No number is Earth's: the two that were (8.9 days
for water in the air, 0.59 of land rain given back) are gone, with blocks `moisture_reach`, `rain_along`,
`rain_march_step` and `sea_moisture_pickup`, and the setting `cover.reach_km`.

Rivers, glaciers, dunes and climate zones read a whole band's rain, sea and land together. They now ask
`rain::on_cells` for each place's own, as living cover does. (Ice ages still read the band.)

Cloud cover is a formula on rain with one number fitted to Earth's mean cover of 0.64. With the dry bands' rain right
that number was set again to the same mean (fudge RN1-cloud-from-rain). It is the only refit. No temperature moves.

The day's cloud (`sse-weather/src/synoptic.rs`) had a fault that more cloud at 45 degrees showed up: decks that share a
weather field lie over one another more than chance would have them, so the day's sky was on average clearer than the
season's (0.57 against 0.65). Every deck now stands the same step nearer to full (`overlap_lift`), which keeps the
season's total to 0.02. And a valley no river has cut could stand a rounding above its own ground; it no longer can.

## Measured on the real Earth

| | before | after | with NOAA's rain |
|---|---|---|---|
| match with the real rain map (correlation of roots) | 0.31 | 0.63 | 1 |
| real green ground found | 0.66 | 0.98 | 0.99 |
| real forests found | 0.31 | 0.62 | 1.00 |
| real bare ground kept bare | 0.60 | 0.39 | 0.50 |

Tried and dropped: keeping every drop of the water that climbs (the Sahara turns to grass), rain in step with the air's
water (the same), a steeper power (the Congo dries), land heat drawing in the monsoon (it moved little), and
air drained at each range's crest (fudge RN1-weak-rain-shadow: deserts right, a third of the forests gone).

## The first try, and how this differs

The try of 25 December (project files `sse4/patches/inland-rain.patch`) was held: the Sahara, the Atacama and middle
Australia came out too green. This keeps cause 1 above (heat counted twice), its cloud number, its
`climb_over` and its per-place rain for rivers, dunes and zones, and changes the rest:

| | 25 Dec | now |
|---|---|---|
| each band's air | as damp as the band's own share of sea | as damp as the world's sea allows |
| time | one yearly mean | four parts of the year, winds and rising air moving with them |
| what carries the water | mean wind along the band; stirring by the heat's D | wind at the height the vapour rides, the overturning's drift, stirring outside the overturning only |
| water the land gives back | 0.59 everywhere, Earth's | Fu's rule, by each place's rain and sunlight |
| how rain falls off in drier air | one residence time, 8.9 days, Earth's | by the band's own residence time |
| Sahara cover | 0.74 | 0.10 |
| Atacama cover | 0.30 | 0.68 |
| middle Australia, trees | 0.11 | 0.24 |
| inner Congo, western Amazon | grassland | open forest |

So the Sahara is mended and the wet tropics are better, but the Atacama and middle Australia are greener than in the
try that was held. (The 25 Dec figures are from that thread's notes, not measured again.)

## Still wrong

- Behind mountains: Nevada gets 1.2 of its band's rain (observed 0.3) and grows forest; the eastern United States 0.6
  (observed 1.2).
- India (0.3 m a year against 1.2) and Kansas are dry; the middle of Australia (0.7 against 0.26), the Atacama and Los
  Angeles are too wet. The climate's winds have no east and west, so there is no monsoon low and no dry high.
- The Everglades at 25.5 N, 80.8 W lie below the sea in our heights, so nothing roots there. That needs the heights
  mended, not the climate.

## Checks whose expectation moved

Asked of Alex on a card, 28 Dec; not to merge without the yes.

- `ocean_cover_tests::a_range_casts_a_rain_shadow`: was under 0.4 of the band's rain; now under 0.7 of the slope that
  casts the shadow.
- `living_tests::the_real_earth_grows_where_it_should`: trees in middle Australia under 0.3 (was 0.05), cover in the
  Sahara under 0.12 and in the Atacama under 0.75 (both were 0.05). "Everest" now asks at the summit: 28 N, 87 E is a
  slope at 5,345 m, where real alpine turf grows, and was bare only for want of rain.
- `living_tests::a_world_set_to_jungle_is_read_as_one`: asks in dry central India, since middle Australia is full
  already; a jungle setting must leave the Sahara without trees (was: cover under 0.05).
- `sse-climate/src/water_tests.rs`, `sse-surface/src/wear_tests.rs`: dunes and the driest rivers are asked of an inland
  place with a tenth of its band's rain, since a whole band is no longer rainless; 19 dunes in 20 lie within 45 degrees.

New: `living_tests::rain_reaches_inland` (Amazon, Congo, Atlanta, Kennedy, Sahara).

## With FE3d, a cold world's sea freezing band by band

Goes in the same pull request (`packages/FE3-same-clouds-on-the-way-down.md`). Earth's fixture cooled from 288 to 250 K:
rain falls smoothly from 0.85 m a year (288 K) through 0.55 (273 K) to 0.34 (264 K), as much falling as rises, and land
keeps 0.86 to 0.90 of its bands' rain throughout. At 262 K the world is frozen over and the sea goes, as FE3d says. Test:
`a_half_frozen_sea_still_waters_its_land`.

## Speed

One world's rain takes 90 ms (native, one core, optimised). The solver first took over four times that in a test build:
it now reads each row's rain law off a table of the block's own answers and works out what joins the cells once. A
survey asks for it once for the ground, once for the zones and once or more for the wear.

In a browser on the cloud machine (full kernel build), Earth is drawn 6.0 s after the click, against 5.5 s on the base
in its steadier runs (three loads, twice each; the base's other runs took up to 7.0 s). The kernel file is 22.60 MiB,
0.02 more than the base.

The drawing's own copy of Earth's mean ground wetness (`LAND_AS_IT_LIES` in `ground-optics.ts`, about which bare land's
tones are drawn) is measured again from the kernel's fields: 0.35, was 0.25. Its mean share of loose cover stays 0.49.
With it Earth's bare land is drawn at 0.287 against the kernel's albedo of 0.285; without it, 0.267. The check of this
(`ground-albedo-sol.test.ts`) asked for Earth's ground by the rows of an airless world, which no view does, and so
failed on wetter soil; it now asks as the views do, by the world's own record, with its limit unchanged.

## Recorded answers that moved

Reason for all: rain falls in other places, so ground, rivers, plants, sound and weather that read it move. Core
`contract.jsonl` and areas ground, groundworks, landforms, living, place-weather and sound; surface-cover,
surface-wear, weather, weather-swap, weather-storms; block contracts; the reach lists of the blocks added and removed.
Epoch `2026-12-28-rain-reaches-inland`.

## Joined with main (29 Dec 2026)

Main with PR 1443, 1459, 1467 and 1468 taken in: no recorded answer moved again. The Destroy button keeps main's own mend
(PR 1456). Alex accepted the loosened checks ("Accept and log the wrong places", 29 Dec 2026 09:29 UTC).
