# Status: rocky-world clouds by stirring

Owner thread: "Make rocky-world clouds by stirring". Covers: RC. Design: `handover/design/SSE4-rocky-clouds-by-stirring.md` (accepted by Alex 6 Dec 2026).

Only the owner thread edits this file. One row per package: update it in the same pull request as the package.

| Package | State | Log |
|---|---|---|
| RC1 a flow for any world: `folds::FlowTable` (the giants' carry table's common part under the same names), `want: "carry"` answers a rocky world with it, `CarryStorm` gains `rises_and_falls` and `drift_lat_deg_d` (left out for giants) | done, PR 1033 | packages/RC1-RC3.md |
| RC2 rocky clouds carried round their storms: `folds.rs` closed-form carrier in `cell_at`'s day's cloud; renewal from the largest eddy's turnover time; storms honour the spin (sense and track) and move smoothly between track points; weather goldens and core lines moved once | done, PR 1033 | packages/RC1-RC3.md |
| RC3 decks carried by the folds on the GPU (`deck-folds.ts`, `gpu-cloud-decks.ts`); the pattern rides the flow; `lastZonal` side channel removed; browser check `tests/ui/deck-folds.e2e.mjs` | done, PR 1033 | packages/RC1-RC3.md |
| VC1 an air's own heat capacity and Venus's acid cloud: gases' cp(T) on the master data sheet (NIST-JANAF) and one block `sse_climate::air_heat` for every dry adiabat (weather's three switched; climate's four go with "Build seasonal ice caps"); sulphuric acid on the sheet, condensing from vapour the chemistry makes; a chemical deck sits where its substance saturates | built, PR open | packages/VC1.md |
| RC4 one roll (`settle-kit`) for giants and rocky; six row slides and `giant-detail.ts`'s winding deleted | next | |
| RC5 compare and drop the stamped fronts | waits on real pictures | |
| FE2 clouds gather into fields larger than a cell, thin at the edge and thick in the core; bare land under air shaded by the kernel's wetness and loose cover (`cloud-cover.ts`, `gpu-cloud-decks.ts`, `ground-optics.ts`) | done, renderer only | packages/FE2-clouds-and-land-from-space.md |
| FE3 the landing asks for the same day as the view from orbit, and flies through the same clouds (`sky-clock.ts` `weatherDay`, `ground-cloud-patch.ts`, `gpu-weather.ts`) | done, and a trace of rain is not a grey day (FE3b); clouds have a real base, the orbit view knows land from sea, and the card and the sky agree (FE3c); a cold world keeps its sea and clouds until it freezes over (FE3d); too little cloud off Peru and Namibia, players' screens and clouds with depth left | packages/FE3-same-clouds-on-the-way-down.md |
