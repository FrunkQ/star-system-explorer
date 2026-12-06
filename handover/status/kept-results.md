# Status: Kept results (speed)

Owner thread: "Assess speed for real-time pictures". Covers: KR. Plan: the "SSE4 speed plan: real-time pictures" document (2 Dec 2026), agreed by Alex the same day ("full agreement with your performance plans"). Measurements and the probe: project files `sse4/perf-probe/`.

Only the owner thread edits this file. One row per package, updated in the same pull request as the package. Logs are in `handover/packages/`.

| Package | State | Log |
|---|---|---|
| KR0 the probe in the PF readout | already there: the PF readout records each kernel op's own time and reply size (`ui-contract/src/perf.ts`) | none |
| KR1 quick wins | the session keeps plain system reads per state, so Play and the clock no longer re-read the whole system; the phone photograph reuses the live view's surface and sizes the still to the device's measured speed. First batch PR 941 (merged). Second batch: ground read packed, 64 climates kept, the live globe held during a postcard, relief-only recipe changes re-tilt the kept surface. Third batch (Alex 3 Dec, "Reuse"): the Orbit atlas is built at its thousand-year key date (it was first-asker-wins), and the weather's land and climate keeps share that date. Still to do from the plan's list: batch weather, Play asks positions only, detail by screen size | packages/KR1.md |
| KR2 the kept-results store | owner thread "Build the one kept-results store" (6 Dec 2026, coordinator's assignment, duplicated-systems review row 3). KR2a and most of KR2b: crate `sse-kept`, one store per kernel in force for every call, `on`/`off`/`check` (kernel tests run in check), seven kernel keeps moved onto it and deleted (envelope twice, Orbit atlas, survey, climate, land, baked tables, field reads) plus two dead ones; an edited world now draws new ground; stains no longer depend on what was asked first. No golden moved. KR2d (speed audit item 5): `surface.tile` keeps each ground tile as raw numbers, named by its atlas's key; `climate.ice_ages` (a full survey reuses the quick one's); the envelope's record is only the settings it reads, so quick and full surveys share it. Next: KR2b's grain ladder rows (moves core goldens once; tile seasons snap there), KR2c the screen store | packages/KR2a.md, packages/KR2d.md |
| KR3 to KR7 | not started; see the plan | none |
