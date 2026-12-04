# Status: the system edit screen (track WH, build side)

Owner thread: "Build the system edit screen" (Opus, opened 2 Dec 2026). Design: `handover/design/SSE4-world-histories-design.md` sections 2C, 2E and 2G (the design thread owns `status/world-histories.md`). Mock-up version 9/10: https://claude.ai/artifact/NCRpzYZhTp3F5Sk4pjuPaM, followed for flow, not layout (Alex, 1 Dec: "not slavishly follow this design but adapt to be fast and efficient and better in line with the existing UI").

Only the owner thread edits this file. Index and standing rules: `handover/START-HERE.md`.

Screen "Edit the system" (`packages/views/system-edit`, document `packages/shell/src/documents/system-edit.gm.json`): on the rail at system scale, group Look, on Explore and Edit (desk-rail rule: Explore and Edit list everything; off Play). Placing exactly stays with the chart (drag along the orbit) and the card (type figures): this screen gets a world close enough and hands over.

| Package | State | Log |
|---|---|---|
| WH8a the strip: star at the top, worlds and belts outward with the chart's marks, the star's lines as ticks (rock, soot, frost, dry-ice, the liquid-water zone's two edges), the spine coloured melting / liquid-water zone / past the frost line; compact key under it (distance, zone tag, the line either side only) | built | `packages/WH8.md` |
| WH8b kernel `star_zones`: condensation lines (formation's temperatures) and the liquid-water zone (Kopparapu 2014 fits as pack data in base-climate) through the light door | built | `packages/WH8.md` |
| WH8c New world: distance slider with a ghost on the strip, name, "Any kind" from the atlas with the class pictures, "What forms here" from formation runs, "Something else" marked impossible; one Undo | built | `packages/WH8.md` |
| WH10 first step, the star page: HR diagram from `describe_star` (press picks the nearest star that can be there), six ready-made stars, mass and age sliders, one change for star and age | built | `packages/WH8.md` |
| Constructs: the strip's "Add a construct" page puts a stock ship, station or site from the stacked packs round the star (distance typed) or at a world or moon; the same picker opens from the chart's "Put a ship or station here" ghost | built (P5a, thread "Add systems and constructs by hand", 4 Dec); constructs are not drawn on the strip itself yet | `packages/P5a-add-by-hand.md` |
| The class bands per kind under the distance slider (2E) | not started; needs a kernel `place_preview` (the class a kind would get at a distance) | |
| Change its history, Terraform it | buttons shown, disabled, naming the waits (K11, K14, AG1 to AG3; megastructure components) | |
| Paired stars on the star page | waits on the system generator's pairs | |

Open faults: the kinds' turning globes did not draw in headless Chromium in the WH8 run (the pre-drawn set's look is out of date, so they draw live, as on the Classes page); check on a real GPU.
