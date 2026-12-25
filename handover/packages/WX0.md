# WX0: weather on the card

Design: "Audioscope and ground weather", section 25 (project files). Alex, 20 Dec 2026: show the local weather when a place is pressed, in any view; players see Now and Outside where their party is, and the rest when the GM shows it ("Yes").

- Press any place on a world's globe or its map, or a storm's mark, or choose a site at Ground: the one card gains a Weather section. Its parts are Now, Sea, Outside, Coming and Through the year. It follows the time bar.
- Kernel: `weather { want: "place" }` with `height_m` and `sea`. It reads the cell, the storms' tracks for ten days, the year's climate and the sea report. `crates/sse-weather/src/place.rs`, `crates/sse-kernel/src/outside.rs`.
- Outside is what the class atlas says of a person there (`Observe.atlas`), never thresholds typed in the screen.
- Players: `LandingShow.weather` is the GM's tick. Without it the players' page gets Now and Outside only.
- The Listen button waits for the audioscope.
- `WANTS` is unchanged on purpose: the core golden quotes it.
- Tests: `place_tests.rs`, `tests/contract/areas/place-weather.json`, `packages/ui-contract/test/place-weather.test.ts`, `tests/ui/weather-card.e2e.mjs`.
