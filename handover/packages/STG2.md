# STG2: one world stage, step C (the Body globe)

Thread "Build one world stage in the renderer", 6 Dec 2026. Design `handover/design/SSE4-world-stage-design.md`.
Alex 6 Dec: keep a plain 2D fallback; drop the older recipe globe renderer.

## What changed
- `gpu-globe.ts` and `gpu-air.ts` are deleted. The Body globe, the players' orbit view, the card's globe without True
  and photographs now draw through the stage and the one world layer (`gpu.ts`).
- `renderer/src/globe-scene.ts` is the globe level's scene: True (physical lighting) wears the world as True does
  everywhere else (baked faces at true slopes, the air shell, the aurora, the finish at the recipe's exposure); the
  survey looks (relief, a time lapse's colouring, today's weather) are a cube-sphere chart mesh of the prepared
  surface, shaded in display values as the canvas tier shades them, with the graticule as lines over it.
- `runtime.ts` `mountGlobe` keeps its job as the globe level (recipe, tier, governor, time lapse, weather, face,
  narration, status) and hands drawing to `createStage`. The tier probe reads the device's capabilities
  (`deviceCaps`) instead of building and dropping a renderer to find out.
- One picture: `GlobeRun.setTrueLook` takes the shared store's look (views/body `true-store.ts`), and Body passes it
  when the store has the world, so the main globe and the card's globe wear the same ground, clouds and air. With
  no store entry yet, True is worn from the tiles the runtime prepared.
- `gpu.ts`: `GpuItem.chart` (a chart globe's display shading), `GpuRing.opacity`, `GpuDraw.clear` (nothing behind:
  the page shows through), `createGpu({ alpha })`. `finish.ts` keeps coverage through the running mean (its mean
  material was opaque, which three writes as alpha 1) and outputs it when the scene is clear.
- The stage sharpens at rest without the finish too (`restLayer`: jittered frames, or the 2D picture at twice the
  size, averaged on `RestLayer` over the live canvas) and marks its live canvas `data-rest`. A canvas tier the person
  chose is always painted, never treated as "no GPU" (that loop hung the page).
- Photographs draw on the shared still layer (`drawStill`), which now averages jittered frames without the finish too
  and reports progress.

## Not changed
- No golden moves. The canvas tier (`canvas.ts`) is unchanged and is the globe's 2D painter.

## Traps found
- Dynamic `import()` of a module the main bundle already holds makes the bundler emit its module-namespace helper,
  and it put that helper in the Kestrel player-facts chunk, which every players page then preloaded (p2p.e2e's
  sealed-screen check). The stage imports its quality controller statically for that reason.
- three's node materials write alpha 1 when opaque (`NodeMaterial.setupDiffuseColor`): a full-screen pass that must
  keep coverage needs `blending = NoBlending`.

## Follow-ups
- The globe's own governor (`mountGlobe` `current()`) still runs beside TrueRun; folding it into TrueRun (with recipe
  stand-ins and the text tier) is the next tidy-up.
- PlayerOrbit does not yet pass the store's look.
- From the speed audit: the world layer rebuilds its scene every frame and each stage makes its own renderer; a
  retained scene and one shared renderer belong to the stage next.

## Checks
- `npm run build` green; `npm run ui:check` clean; `npm run ui:test` 1,626 pass.
- Headless Chromium (WebGL2): render, globe, body-pictures, postcards, system3d, compare, galaxy3d, foam, reference, walk, free-camera and p2p e2e pass.
- `render.e2e.mjs`: the clear-ocean sample is the bluest of its 25 grid squares (same threshold), Alex's choice on 6 Dec, because True now wears the store's clouds.

## Fix, 7 Dec 2026: giants drawn grey in True
- Fault: the world layer baked True's GPU face pictures from the prepared tiles (`composeFaces(p.globe)`). A giant's
  tiles are its grey cloud deck; its colour is the face it wears (the kernel's `seen_rgb`, `withFace`), so all four
  giants drew grey on the Body globe (Uranus and Neptune with only the aurora's pink). Weather and a time lapse were
  lost from True the same way.
- Fix: a recoloured surface says so (`Prepared.worn`: "flat" from `withFace` and a past time-lapse frame, "relief" from
  `withWeather` and today's frame), and `globe-scene.ts` `picture` bakes its faces from the colours shown, with the
  tiles' heights only where the relief is kept.
- Checks that would have caught it, each seen red with the fix removed: `renderer/test/globe-worn.test.ts` (a giant's
  baked picture against its seen colour) and `globe.e2e.mjs` (Jupiter warm, Neptune blue on the Body globe in True;
  without the fix 102,102,99 grey).
- Same day, Saturn opened by a place link had no rings and filled its frame (ladder run 4 on AC-ProArt): while a face,
  weather or a time lapse was worn the runtime dropped the store's whole look, rings and flattening included. Now
  `globe-scene.ts` `underWorn` keeps the store's shape, rings and air and drops only its ground and clouds. Check:
  `globe-worn.test.ts` "keeps the store's rings", seen red with the look dropped.
