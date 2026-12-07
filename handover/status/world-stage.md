# Status: One world stage (STG)

Owner thread: "Build one world stage in the renderer" (6 Dec 2026). Covers: STG, architecture review row 1 (project files `sse4/audits/duplicated-systems-2026-12-06.md`). Design: `handover/design/SSE4-world-stage-design.md`. Alex 6 Dec: keep a plain 2D fallback; drop the older recipe globe renderer.

Only the owner thread edits this file. One row per package, updated in the same pull request as the package. Logs are in `handover/packages/`.

| Package | State | Log |
|---|---|---|
| STG1 the stage, steps A and B | built: `renderer/src/stage/` (stage, camera control, projection and picking, generic 2D painter, one shared still layer); Galaxy 3D, Web 3D, Sizes, the star galleries, the card's True globe, class stills and System 3D draw through it | packages/STG1.md |
| STG2 step C, the Body globe | not started: Body globe, players' orbit, card globe, photograph and postcards onto the stage; delete `gpu-globe.ts`, `gpu-air.ts`, `photograph.ts`'s renderer and `mountGlobe`'s drawing | none |
| STG3 step D, other scenes | not started: ship, station, builder, ground, light path, black hole in the stage shell | none |
