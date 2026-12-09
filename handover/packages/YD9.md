# YD9: one material and texture library

Thread "Build one material and texture library", 8 Dec 2026. Asked by Alex 8 Dec 12:58 to 15:33 UTC (Shipyard design
questions 9 to 20, "YEs to all"): procedural textures "simple, efficient, compact, fast", "all GPU friendly", "all teh
matreials properties a modern GPU can provide... even transpatrent", available "in teh main prog", and users adding
their own through a designer. Design note `handover/design/SSE4-material-library.md`.

## Done

- `packages/renderer/src/materials/`: `texture-recipe.ts` (format, check, processor value, stats), `material.ts`
  (format, check, base chain), `library.ts` (Library, readLooks, skinMaterial, paintedMaterial, swatch),
  `texturizer.ts` (families and settings to a recipe), `gpu-material.ts` (one shared node material per resolved
  material; addGlow on own copies; extraLight hook for lamps).
- `ladder-noise.ts` gains `hash2`; recipe code runs on the processor and on the GPU from one source.
- Ship (`gpu-ship.ts`) and station (`gpu-station.ts`) models and the builder (`builder-scene.ts`) draw from the
  library; the old panel texture and cell texture are gone. Builder parts carry metre texture coordinates
  (`builder-shapes.ts` `metreUVs`).
- `packs/base-ships`: `built_textures` (16) and `built_materials` (24); every skin surface names a material. No
  coatings, so no figure moves. `crates/sse-pack/pack-contents.json`: two rows in the looks group.
- Ship builder Paint tab: a Finish row of swatches drawn by the library; a colour keeps the surface's plating, a
  finish replaces it. Texturizer section: family, size, sliders, Surprise me, Another scatter, preview, "Use on
  <part>", kept in the build's own `looks`.
- Ship and station plans take the looks from the base-ships read their owners already make (no new pack fetch; SD1
  ledger unchanged).
- Tests: `packages/renderer/test/materials.test.ts` (11), shared cases `tests/formats/sse.texture-1.json`,
  `sse.material-1.json`.

## Not changed

No kernel code, no golden. Wireframe looks unchanged (they draw polygons, not materials).

## Screens

`sse4/handover-screens/YD9-screens/` in project files.
