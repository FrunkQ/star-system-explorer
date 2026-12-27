# WX0b: star weather for worlds with no air

Alex, 27 Dec 2026, on the Moon's Weather panel (15 °C at midday, "No storm in the next 10 d.", four seasons): "No atmosphere makes weather hard". Agreed shape: on a world with no air the panel is star weather: the star's storms as the forecast, radiation warnings from them, and what they do to the ground in the panel's words. Impacts count too.

- Cause: the `place` read gave every world the band climate's one temperature (the balance of a whole day's sunlight, 288 K on the Moon), an empty weather forecast and that climate's seasons, whatever air it had.
- Now a world with solid ground and a pressure under `air_min_bar` (base-surface; its own pressure, never its class or name) gains `data.airless` in `weather { want: "place" }`. Worlds with air answer as before.
- The ground's heat: `crates/sse-climate/src/airless.rs`, 48 readings through the local day, by heat sinking into the ground and glowing out. Its laws are blocks already in force. Moon at 5 N: noon 378 K, before dawn 116 K. Diviner: 387 to 397 K and 95 K (Williams et al. 2017).
- From space: `crates/sse-kernel/src/star_weather.rs` gathers what other engines already know: cosmic-ray dose, the star's wind and whose magnetic field holds it off, falling dust, and the rate of new craters from the world's own impact history.
- The star's storms: `starStorms` (`packages/renderer/src/live-star.ts`), the same `read_activity` flares and ejections the drawn star shows, aimed at the planet the world is or circles. Up to a year ahead.
- The words: `weatherWords(place, hour)`. At Ground the hour is the one in view. On the globe there is no hour, so the day's range is given.
- Players without the GM's tick get what it is like there, not what is on its way.
- Left out on purpose, because nothing works them out yet: the dose a storm adds, the dose inside a planet's radiation belts, lofted dust and plasma swirls.
- Tests: `airless_tests.rs`, `star_weather_tests.rs`, `place-weather.test.ts`, `live-star.test.ts`, `tests/ui/weather-card.e2e.mjs`. No golden moved.
