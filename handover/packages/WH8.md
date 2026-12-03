# WH8 and WH10 first step: the system edit screen (2 Dec 2026)

World histories design sections 2C, 2E and 2G. Asked for by Alex in the design thread (1 Dec): "this is the "edit screen" at the system level. We will need something for constructs too - so placeholder that in the UI ... not slavishly follow this design but adapt to be fast and efficient and better in line with the existing UI. Remember a user can also DRAG a planet in orbit and hand type on the object - so this is good for initial population and adding new things and getting them close enough".

## What was built
- **Kernel `star_zones { luminosity_w, teff_k, offered? }`** (`crates/sse-kernel/src/zones.rs`, tests `zones_tests.rs`, golden area `tests/contract/areas/system-edit.json`). Read-only, Cost::Trivial.
  - Condensation lines: formation's own temperatures (`sse_formation::disc::LINES`: rock 1400 K, soot 500 K, water 135 K, CO2 47 K, CO 20 K), each found by bisecting the `sse.climate.equilibrium_temperature` block (albedo 0) over the light at a distance from the light door. These are where a bare grain in the star's light *today* would condense, not the disc's lines at formation (the note says so).
  - Liquid-water zone: Kopparapu et al. 2014 (ApJL 787 L29) runaway-greenhouse (1 Earth mass) and maximum-greenhouse fits as pack data, `provides.other.water_zone` in `packs/base-climate` (key added to `crates/sse-pack/pack-contents.json` under physics). Earth's light is the door's at 1 AU from `L_sun`; outside 2600 to 7200 K the fit is read at its end with `outside_fits`.
  - Settings come only from the stack (side-door ledger). The shell's stack does not carry base-climate, so the shell offers that pack's block as `offered` (served at `packs/base-climate.json`, as base-atlas and base-names are); a stacked block always wins.
  - `law_in_force` in `sse-surface::starlight` made `pub` so the zones read light through the same law (light-door audit).
- **ui-contract** `system-strip.ts`: ticks, stretches, the compact key's two lines, rows in order, the log distance slider. `session.starZones`. Test `packages/ui-contract/test/system-strip.test.ts` (pure functions and a kernel round trip).
- **View** `packages/views/system-edit` (`SystemEdit`, `NewWorld`, `StarPage`, `star-presets.json`), screen document `system-edit.gm.json`, wired by `packages/shell/src/screens.system-edit.ts`. On Explore and Edit (desk-rail test: Explore and Edit list every entry); added to the off-Play list in `tests/ui/desk-rail.test.ts`.
  - The strip and the page scroll on their own on a wide screen (the view sizes itself to its scrolling area); on a phone the page flows.
  - New world writes through `placeClip` and `placeBodies` (one Undo). The star page writes star fields and the system's age through `commitFields` (one change).
- Callisto fault (Alex's screenshot, "What it is made of: like Earth" beside "cold ice lid"): words only. The kernel reads a small world's ice from its density when no makeup is set; `Handles.svelte` now says so. The separate physics fallback (`adopt.rs`, core share set to Earth's 0.32 for icy moons) was reported to the coordinator, not changed here.
- Browser check `tests/ui/system-edit.e2e.mjs` (desk and phone): frost line between Mars and Jupiter, Earth inside the liquid-water zone, the key, the star diagram, New world's ghost, a world added as one change, the constructs placeholder. Not added to `ci.yml` (a CI change goes to Alex). Screens in project files `sse4/handover-screens/WH8-screens/`.

## Registers
- Fudge row F-WH8 (climate table) for the fitted edges; a "Candidates to move into flows" row for the polynomial as a block.
- Citation: Kopparapu 2014 was already on the list (`kopparapu2014`).

## Not done, and why
- Constructs: placeholder text; placing constructs by hand is P5a, parked by Alex until the UI is settled.
- Class bands per kind under the distance slider: needs a kernel `place_preview` (the class a kind would get at each distance). Never faked.
- Change its history and Terraform it: disabled, naming K11, K14, AG1 to AG3 and megastructure components.
- Paired stars: wait on the system generator.
- The kinds' turning globes did not draw in headless Chromium within 90 s (the pre-drawn set's look is out of date, so they draw live); the tiles keep a blank circle until they arrive. Needs a look on a real GPU.
