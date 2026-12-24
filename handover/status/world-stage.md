# Status: One world stage (STG)

Owner thread: "Build one world stage in the renderer" (6 Dec 2026). Covers: STG, architecture review row 1 (project files `sse4/audits/duplicated-systems-2026-12-06.md`). Design: `handover/design/SSE4-world-stage-design.md`. Alex 6 Dec: keep a plain 2D fallback; drop the older recipe globe renderer.

Only the owner thread edits this file. One row per package, updated in the same pull request as the package. Logs are in `handover/packages/`.

| Package | State | Log |
|---|---|---|
| STG1 the stage, steps A and B | built: `renderer/src/stage/` (stage, camera control, projection and picking, generic 2D painter, one shared still layer); Galaxy 3D, Web 3D, Sizes, the star galleries, the card's True globe, class stills and System 3D draw through it | packages/STG1.md |
| STG2 step C, the Body globe | built: the Body globe, players' orbit, card globe without True and photographs draw through the stage (`globe-scene.ts`); True wears the shared store's look; `gpu-globe.ts` and `gpu-air.ts` deleted | packages/STG2.md |
| STG3 step D, other scenes | built: one renderer door (`stage/device.ts`) for every live view and off-screen GPU work; ship, station, builder, Land (ground, caves), the way down and the black hole are layer stages with no renderer, size or loop of their own | packages/STG3.md |
| STG4 step E, one camera controller and the view port | built: `ViewPort` on view handles (`ui-contract/src/view-port.ts`), the stage's `camera` binds the one controller (`bindCam`, now with look around and Fly) and answers the port; System 3D, Galaxy 3D and Web 3D moved onto it; the Body globe has a `statePort`; bookmarks and the postcard photograph go through the ports; `JourneyPort` folded in. Ships, station, builder, Land, way down and black hole are next (E2) | packages/STG4.md |
| STG5 step E2, the remaining cameras | built: ship plans, station plans, ship builder, black hole and the way down on `bindCam` through the stage's `camera` (screen slide, pinch, middle-button slide, no-wheel option); `poseOfModel`/`modelOfPose` for model viewers; the black hole's handle has a port; the way down refuses a pose in words. Land on the controller's walk mode (STG5b: drag keeps Land's direction, keys held by the controller, port on its handle) | packages/STG5.md |
| STG6 True's shaders built in the background, and prepared while the page is quiet | built: no other tab is held while True opens; `stage/builds.ts`, `stage/warm*.ts`; one material a kind of bake | packages/STG6-shaders-in-the-background.md |
