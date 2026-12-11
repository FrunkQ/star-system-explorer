# CB3: the Workshop's Sensors maker (11 Dec 2026)

Thread "Build the Sensors blend editor". Design `handover/design/SSE4-camera-bar-design.md` section 2b (Alex's words of
11 Dec 01:21 to 01:23 UTC), status `handover/status/camera-bar.md`. Plan it was built from: project files
`sse4/designs/CB3-blend-maker-plan.md`.

## What changed
- **A blend is a lens.** `ui-contract/src/blend.ts` (pure): `newBlend` (a copy of the sensor in use, "<name> (mine)",
  id `blend-<slug>`, never a taken or built-in id), layer edits (`addLayer` to `MOST_LAYERS` 6, `setLayer` where the
  label follows the source while it is the source's own name, `moveLayer`, `removeLayer`), `blendProblems` (the one
  `checkViewLens` plus a blend's own rules), `blendNotes` (how it will be drawn, never a refusal), `blendPack` and
  `blendsFromPack` (`sse.pack/2`, `provides.other.blends`, out and back exact), `readBlends`, words for sources.
- **The one list** (`view-lens.ts`): `withViewLenses` never replaces a shipped lens; `withoutViewLenses`; `blendLenses`
  (every composite lens: the five built-in, a pack's, the viewer's own); `viewLensById`, `lensesInBand` and `nextLens`
  take a carried blend in place of the old mix. `MINE_LENS`, `lensFromMix`, `lensMix` are gone; `lensFromOld` lost its
  mix argument.
- **The view choice carries the blend whole** (`view-controls.ts`): `ViewChoice.blend` replaces `ViewChoice.composite`
  (not read: no V4 backward compatibility). `withLens` keeps it when the lens is someone's own (or the carried one),
  drops it for any other; `readViewChoice` reads it back as origin "card" and accepts the lens id it names; the device's
  kept lens carries it; a postcard's front keeps it in True (`frontView`). A carried blend also on the list shows the
  list's origin ("mine").
- **composite.ts** keeps only the drawing side (layers, colours, the phone's two, `fitMix`, the legend). The tick
  list's `toggleLayer`, `recolour`, `readMix`, `presetMix`, `compositePresets`, `withCompositePresets`, `DEFAULT_MIX`
  are gone.
- **chart-grammar**: `SpectrumStrip` (lifted out of `SensorPanel`, one drawing for the panel and the maker);
  `LensSwitch` lists the blends (built-in, pack, yours) under the Lens switch and has no tick list; `SensorPanel` adds
  "Make a new blend" and "Edit <name>" (only where the shell gives `onblend`, never on a player's seat);
  `BlendMaker` (name, live spectrum, layers with kind, source, natural or colour, label, order, remove; add a layer;
  legend and why; problems in words; notes; Keep and look, Keep, Start a copy, Delete).
- **The Workshop's Sensors screen**: view `sse.view.blends` (`views/blends`), screen document `blends.gm.json` with its
  own `rail` entry ("Sensors", Workshop group), listed by `shell/src/screens.blends.ts`. Kept with
  `writeMade("blends")` (new made kind, saved in the campaign file); loaded on the lens list at start before any kept
  choice is read (`syncBlends` in App), and again on every change. A pack in the stack that provides blends adds them.
- **Command `blend`** (`from`, `edit`): opens the maker through the one door (`ws.blendAsk`); the sensor panel's buttons
  run it. **Orac** can draft a blend (`blendTarget`, the same check).
- Players' screens show no maker; a seat's sensors already filter what it can draw (`lensOk`).

## Checks
- Unit: `packages/ui-contract/test/blend.test.ts` (new start from each kind of lens, ids, layer edits and the six-layer
  limit, refusals in words, notes, pack round trip exact and a bad blend named, the list joining and leaving, a choice
  carrying the blend through the device, a card and a reload where it is not on the list). `composite.test.ts` and
  `view-lens.test.ts` follow (the five built-ins are the composite lenses; old `composite` not read).
- Browser: `tests/ui/blends.e2e.mjs` (added to CI): the panel lists the five built-in blends and no tick list; Make a
  new blend opens the maker on Hot and cold (mine); name, add a layer, make it H-alpha, an empty name refused; Keep and
  look; on the chart the view is in it, it is in the panel as yours with Edit; Edit opens it; the kept choice opened on a
  device that never had the blend still draws it (origin card); a built-in drops it; Delete; the state hash never moves;
  a phone's maker says it draws two bands. `tests/ui/composite.e2e.mjs` (not in CI) presses a blend for the old preset.
- `tests/ui/players-reach-ledger.json`: the GM tools count rises from 11 to 12 for the Sensors screen (a Workshop tool,
  never sent to players), on Alex's answer to the card of 11 Dec.

## Not done here
- 3D and True still lay one picture per band of light (`lensLayers`), so lines and ranges in one band are drawn as that
  band; the maker says so. Drawing a narrow line or range on its own is renderer work, not CB3.
- The spectrum strip's region names overlap on a phone (as in CB1's panel); for the UI shrink round.
