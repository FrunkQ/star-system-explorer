# LN1 part 1: one lens record, one list, one Lens control

Track LN (`status/lenses.md`), design `design/SSE4-one-lens-design.md` sections 3.2 to 3.5 and 3.9 (accepted by Alex
30 Nov 2026). Builder thread "Build the one lens system". Presentation only: no kernel change, no golden moved.

## What was built
- **One record, one list.** `packages/ui-contract/src/view-lens.ts` and `view-lenses.json`. A lens is layers (a sheet
  light band, a view band's whole span, an emission line, a wavelength range, or a field such as the magnetic field),
  each laid in a colour or "natural", and a mode (symbols, eye, camera, composite, single). Honesty is worked out from
  the mode and refused if typed. The nine Light recipes (`shell/src/documents/light.recipes.json`, deleted) and
  Composite's three presets (`composite-presets.json`, deleted) are now one list, with Mag and the chart's own colours.
  `compositePresets()` reads the composite lenses of that list; `withViewLenses` adds a pack's or Orac's, refusing an
  unsound one with its reason.
- **Each lens lives under one band switch entry**, read off the view bands its layers fall in (`lensBand`): Visible
  holds the chart's own colours, Eye, Camera, the Hubble palette and Bicolour; Infrared holds Thermal then Near
  infrared; Composite its presets and the viewer's own mix.
- **The lens in the view choice** (`ViewChoice.lens`, `lenses` = last used per band, `composite` = the viewer's own
  mix). A bookmark and a postcard carry it with nothing added. Choices kept before LN1 with `band` still read
  (`chosenLens`, `choiceBand`).
- **One per device** (question 5): the lens is kept as `sse4.lens` and laid over whichever view choice a desk or level
  recalls (`withDeviceLens`). A device that kept `light.gm` and a band starts on the lens they meant
  (`readDeviceLens`). The keys `light.gm` and `light.players` are no longer written.
- **One Lens control** (`chart-grammar/src/LensSwitch.svelte`, inside the view controls' Show fold where Band was, same
  number of presses): Visible, Infrared, Ultraviolet, X-ray, Radio, Mag, Composite. Pressing the lit one again steps to
  that band's next lens this view can draw, round to the first; another band comes back on the lens last used there.
  Under the row: the lens's name, honesty and legend, and what the next press gives. The chip says the lens where its
  band has several ("HUD on · Infrared: Thermal infrared").
- **Never the wrong name**: a view that cannot draw the chosen lens shows Visible's first lens it can and names that
  one; the chart's own colours are a chart's only (3D and True fall back to the eye).
- **The Light control is gone as a chooser.** `LightControl.svelte` became `LightLegend.svelte`: the honesty chip and
  "What the colours mean" panel (legend, channels, stubbed spectra body by body), shown only while a lens paints marks.
- **Players** get the same control (`shell/src/PlayersLens.svelte`, spec `players-controls.ts`), taking `BandLimits`
  ready for LN7's seat filter.
- **Shrink-only ledger of private band lists**: `scripts/audit-band-lists.py` counts views that narrow the band to a
  private few, keep a record of words per band, or ask the sky by its own letter; ledger
  `handover/packages/LN-band-lists.txt` (29 sites in 14 files: system 3D, galaxy 3D, the sky and the Window, the
  globe's picture, the ground, the black hole, the renderer's star and galaxy code, the postcard still). In
  `scripts/check.sh` and CI (the thread's own CI line). `scripts/test-audit-band-lists.py` sees it go red on a new
  list, red on a moved one left in the ledger, green once shrunk.
- Follow-ons: the guided postcard walk's "light" step now points at the Show chip ("open Show, where the Lens is"); the
  start sheet's "See it in X-rays" opens the same chip; the citation and fudge rows that named the recipes file name
  `view-lenses.json`.

## Checks
- `npm run ui:check` (svelte-check, fail on warnings): 0 errors, 0 warnings.
- `npm run ui:test`: all pass, including the new `packages/ui-contract/test/view-lens.test.ts` (list sound; bands and
  honesty; press again steps and wraps; fallback never mis-names; old choices and `light.gm` read; one per device;
  pack lenses refused with reasons).
- `python3 scripts/test-audit-band-lists.py`, `python3 scripts/audit-band-lists.py --check`.
- Browser, chromium: `light.e2e` (every painting lens reached by pressing its band, again where needed; legend and
  honesty; Node's colour; hash unmoved; kept on reload; players' same control comes back on the band's last lens) and
  the other view-control tests listed in the PR.

## Not done, and why
- Renaming the See as presets' "lens" in code (part 2): about 50 files, held until the desk rename lands so the two do
  not collide.
- No view draws anything new: LN2 is the whole-body floor; System 3D's Ultraviolet and Radio still draw Visible.
- Exposure stays its own switch beside the Lens (LN3 folds the amount into the lens record).
- The lens editor ("Make your own") is today's Composite tick list; LN8 grows it.

## Part 3 (1 Dec 2026): the Lens is True's alone

Alex, 1 Dec 2026 (design section 3.0, ruling `2026-12-01-lens-in-true-only`): "true is the only one that should even
have the lens option". What changed:
- `viewOptions` returns `lensOn` (True only). Outside True the lens shown is the view's own look (the chart's own colours
  on a chart, the eye's plain look in 3D and Wireframe) and there is no lens line; the lens chosen is kept and comes back
  with True. ViewControls shows the Lens, its line and Exposure only in True.
- Mag is the field drawn round each world, a diagram rather than a light, so it is a Field switch (Off, On) in the Show
  fold in any style that draws it (`ViewChoice.field`, `withField`, `MAG_LENS`); a Mag lens kept from before reads as the
  field on. Recommended to Alex on a decision card (pending when built); the walk's Mag step stays 2 presses
  ("Field", "On" in place of "Lens", "Mag").
- The chart's marks are no longer painted by a lens: `App.svelte`'s `markLens` is the chart's own colours outside True.
  The players' chart has no Lens (`PlayersLens.svelte`, `players-controls.ts` and the players' mark painting removed).
- The Window is a True view (`window/src/controls.ts`): the sky through it is real light, so its Visible and Infrared
  lenses stay, now in True.
- Tests: view-controls, composite and view-lens unit tests follow the rule (a new one checks Chart, 3D and Wireframe keep
  their look, the lens comes back in True, and the field shows in any style); `tests/ui/view-controls-page.ts` reads Mag
  from the Field switch; light, composite, mag, walk and window e2e follow.
