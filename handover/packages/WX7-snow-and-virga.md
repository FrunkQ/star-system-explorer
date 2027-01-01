# WX7: snow, virga, rare storms, and what falls inside giants

Thread "Add snow and virga to worlds and giants". Alex, 1 Jan 2027: "okay we have rain... do we have snow or virga? cool in
gas giants too?", "where would we get the biggest raindrops? that would be cool to see", "titan rain would be cool to see".
His older ruling holds: "rain is not necessarily water - do liquids justice", so nothing here knows a world or its class.

## What was built

- **One way down for anything that falls** (`crates/sse-weather/src/way_down.rs`): a flake or a drop leaves its cloud, melts
  where the air is warm enough, dries in air that is not full of its own vapour, and either lands or does not. New blocks:
  `sse.air.gas_conductivity`, `sse.air.vapour_diffusivity`, `sse.matter.surface_tension_from_heat`,
  `sse.weather.drop_dries`, `sse.weather.flake_melts`. `sse.weather.cloud_held` also gives what its deck sheds.
- **Virga** is what dries before the ground: a place's `now.falling` says "virga", its card "Virga: snow that dries up
  520 m above the ground". The air over dry land is as dry as the land's own share of rain says (`rain::fullness`).
- **Rare storms** (`place::seldom`, block `sse.weather.storm_rain`): where the mean rain is only a trace it comes all at
  once, seldom. Titan gets about one storm a day somewhere, each about 240 mm of methane; between them a place waits
  years. On such a world the card says where the nearest next one is (`storm_away`); players are not told.
- **Inside giants**: every deck's snow and where it melts and dries (`from_here` decks' `falls`), a stop on the line "In the
  ammonia snow", flakes and streaks going by the eye, shafts under the deck, and a line saying what it is.
- **Drawn** (`ground-weather.ts`, `gpu-weather.ts`): shafts that hang under the cloud and fade out where they dry; drops,
  flakes and their speed by height; no splashes, wet ground or sound of rain from virga.

## Traps

- Shafts summed on level slices look like floors: they are summed on upright rings round the eye.
- Snow leaving one deck falls through the next: `fallsPast` asks every deck, not only the one the eye is under.
- `Draws` stream names take no hyphen.
- A dry desert's cloud base lies above its rain cloud's top if the air is taken as damp as over the sea; `cloud_base_over`
  takes how damp it is.
- Titan's id in the sample solar system is under its planet (`saturn/body:titan`).

## Changed shapes

`sse_weather::place::Ground.rain_share` and `PlaceWeather.storm_away` are new; `giants::Deck.snow_kg_m2_s` is new;
`settings::Falling.flake_width_m` is gone (a flake is its drop's own mass) and `storm_warms_k` is new.

## Not done

Carbon dioxide snow in Mars's polar night. Ammonium hydrosulphide cloud sheds nothing. No shear, so shafts hang straight.
The line outside on the ground's own display does not name virga. Rows: WX7-way-down, WX7-shafts, WX7-rare-storms.

## Titan's seas are on record now

The Solar System's Titan had methane in its air and no sea on record, so its climate had no liquid and never rained.
`scripts/build-base-sol.py` gives it `sea.liquid` methane and the mass of its seas and lakes (about 70,000 km3, Hayes 2016;
the figure is unverified). The kernel lays them in its low ground, 0.6% of it (about 1% is measured), and the climate
rains most at the poles, where Titan's own lakes are. This moves every golden that reads Titan's ground or air.
