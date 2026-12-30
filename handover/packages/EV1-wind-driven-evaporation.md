# EV1: each belt's own wind takes water off its sea (30 Dec 2026)

Thread "Bring back green on Earth". The storm belts were too dry (0.72 m a year at 47 N, 0.92 measured), and Alex let one
check wait for the cure on 30 Dec ("Yes, allow it and log it", cmsg_01GfHXPYo5jriztTyorb19BH9j8YKnDrPtQ2A2L46Um7kk).

## What was wrong

Evaporation had one exchange speed for every belt, 0.0115 m/s, fitted to Earth's mean rain. Nothing in it knew how hard
the wind blew, how thick the air was or how strong the gravity.

## What stands in its place

No number is fitted to rain any more. `crates/sse-climate/src/sea_air.rs` steps these blocks, for any liquid under any air:

| block | what it gives |
|---|---|
| `sse.climate.wind_by_ground` | sea wind and land wind under one push, by their drags |
| `sse.climate.overturning_wind` | the flow toward the rising air, from the heat it carries |
| `sse.climate.rising_air_wind` | the wind rising air raises itself: shallow stirring, and rain clouds |
| `sse.ocean.sea_grip` | how fast that wind takes heat and vapour off a sea (waves, smooth water, viscosity) |
| `sse.climate.cloud_foot`, `sse.climate.sea_air_gap` | how much colder the air is than the sea it lies on |
| `sse.climate.evaporation` | the vapour that leaves |

The trades meet where air rises that season, not at the equator. The energy that reaches the sea still holds evaporation.
The currents (`ocean.rs`) lose their warmth by the same wind.

## Measured

Rain by latitude, m a year, against NOAA's GPCP v2.3:

| | before | after | measured |
|---|---|---|---|
| 47.5 N | 0.72 | 0.88 | 0.92 |
| 42.5 N | 0.78 | 0.89 | 1.00 |
| 27.5 N | 0.73 | 0.73 | 0.70 |
| 2.5 N | 1.75 | 1.74 | 1.72 |
| 2.5 S | 1.44 | 1.41 | 1.42 |
| 47.5 S | 0.46 | 0.64 | 1.04 |
| world | 0.86 | 0.88 | 0.99 |
| error, all belts by area | 0.25 | 0.22 | |

Sea wind at 10 m, m/s, against ERA5 (2001 to 2010, six-hourly, 5.6 degree cells from WeatherBench 2), used as a check only:

| | here | measured |
|---|---|---|
| equator | 5.6 | 5.2 to 5.5 |
| trades, 17 to 20 | 8.2 | 6.8 to 6.9 |
| 48 N, 48 S | 13.4 | 8.8, 10.3 |

Exchange over the wind's speed comes to 1.1 to 1.2 thousandths from breeze to gale, as measured.
Rain on land by place holds level (correlation of roots 0.51 before, 0.50 after; error 0.37 both). Land from 45 to 60 N gets
0.66 m where it had 0.56 (measured 0.71): Moscow 0.77, was 0.69, measured 0.85. India and the Amazon stay too dry.

Seasons at the 68 weather stations do not move: swing error 9.1 C, coasts 5.5.

## Tried and dropped

- Rain clouds' gusts at 0.4 of their heat's speed (the measured gusts inside 100 km): the equator's sea too calm, 2.9 m/s.
  See fudge EV1-rain-stir.
- The same wind law over land, for how the sea's air holds its land's seasons: worse at the stations (9.7 C; 10.4 with the
  reach of sea air following from it). Land and ice keep one speed, now `land_sea.land_exchange_m_s`.

## Left

The westerlies blow too hard (fudge EV1-strong-westerlies), and the south's storm belt is still too dry.

## Checks

`earth_has_three_cells_and_belts_in_the_right_places` asks again for more rain at 47.5 N than at 27.5 N, without the
allowance. No check was loosened. New: three in `sea_air_tests.rs`.

## Stored answers

Recorded once, on top of the Milky Way's own history (PR 1502). Every world with a sea and air: evaporation, rain, cloud,
and with them ground wear, snow, ice, plants, weather and storms.

- `contract.jsonl`: five of its lines, all Earth's or Titan's own ground and weather. No system, star, dry world or galaxy moved.
- Areas `ground`, `groundworks`, `landforms`, `light`, `living`, `place-weather` and `sound`: the same two worlds.
- `surface-cover.json`, `surface-wear.json`, `weather.json`, `weather-storms.json`, `weather-swap.json`.
- `reach/G/`: one new line for each of the seven new blocks.
- `place-weather.test.ts` repeats one stored number: the equator's rain is 8.3 mm a day in it, was 9.
- The whole kernel, climate, ground, plants, weather and page suites pass on these.
