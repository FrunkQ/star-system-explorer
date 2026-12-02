# LN2: the whole-body floor (one lens design 3.6)

Track LN, status `handover/status/lenses.md`. Builder thread "Build the one lens system".

## Part 1 (1 Dec 2026)

What it does:
- `packages/ui-contract/src/whole-body.ts`: the step words (marks, whole body, mapped, full); `lightConditions` builds
  `read_light`'s conditions from what the 3D views hold (radius, own luminosity from `luminosity_sun`, Bond albedo from
  `albedo`, each world lit by the star at the root of its branch at its distance); `powerIn` adds the sheet bands seen in a
  view band; `wholeBodyLevels` lays bodies on a log scale (`WHOLE_BODY_DECADES` = 8) by surface brightness, power over
  disc. Nothing works light out: the kernel's light model (`read_light`, through the light door) does.
- `Session.readLight` (op `read_light`, given bodies).
- `ViewControlsSpec.steps`: each view says how finely it draws each band in its turnable styles; a flat chart is marks.
  `viewOptions` returns `step` and `line` (lens name, honesty, any step short of full); ViewControls shows the line
  (`data-lens-line`, `data-step`) in 3D, True and Wireframe.
- System chart: reads each body's light once per system and set of distances when a shown band is "whole-body", passes
  levels to System 3D as `glow`; System 3D draws those bands (Ultraviolet, Radio) as one mapped grey per body, the star
  without its visible face or glare sprite, and says so (`data-true-band="whole"`). Until the read arrives it draws Visible
  and says it is reading.

Checks: `view-steps.test.ts` (every band drawn in a turnable style names its step; went red on the ground view until it
declared Visible full), `whole-body.test.ts`, system3d e2e picks Radio in True and waits for the whole-body note and step.
ui:check clean, ui:test 1362 pass, band-list ledger unchanged at 29 sites.

Left for part 2: System 3D Infrared still uses the renderer's `thermalGrey` (each body's temperature, the same model in
spirit, not the light door); a world with no albedo on record reflects nothing in the light model (kernel default 0), so
it shows only its own glow; the globe, ground and Window floors.

CI fix (1 Dec): the lens line first sat as a row under the controls, which shortened the black hole canvas and lifted the
starved centre's mean brightness past the test's limit (black-hole e2e line 156; passed with the line removed, failed
with it). The line now sits in the Show fold under the Lens control, and the step is on the controls as
`data-lens-step`. The same push records Alex's 1 Dec ruling (design section 3.0): the Lens is a True control only.
