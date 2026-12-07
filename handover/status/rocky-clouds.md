# Status: rocky-world clouds by stirring

Owner thread: "Make rocky-world clouds by stirring". Covers: RC. Design: `handover/design/SSE4-rocky-clouds-by-stirring.md` (accepted by Alex 6 Dec 2026).

Only the owner thread edits this file. One row per package: update it in the same pull request as the package.

| Package | State | Log |
|---|---|---|
| RC1 a flow for any world: `folds::FlowTable` (the giants' carry table's common part under the same names), `want: "carry"` answers a rocky world with it, `CarryStorm` gains `rises_and_falls` and `drift_lat_deg_d` (left out for giants) | built, PR open | packages/RC1-RC3.md |
| RC2 rocky clouds carried round their storms: `folds.rs` closed-form carrier in `cell_at`'s day's cloud; renewal from the largest eddy's turnover time; storms honour the spin (sense and track) and move smoothly between track points; weather goldens and core lines moved once | built, PR open | packages/RC1-RC3.md |
| RC3 decks carried by the folds on the GPU (`deck-folds.ts`, `gpu-cloud-decks.ts`); the pattern rides the flow; `lastZonal` side channel removed; browser check `tests/ui/deck-folds.e2e.mjs` | built, PR open | packages/RC1-RC3.md |
| RC4 one roll (`settle-kit`) for giants and rocky; six row slides and `giant-detail.ts`'s winding deleted | next | |
| RC5 compare and drop the stamped fronts | waits on real pictures | |
