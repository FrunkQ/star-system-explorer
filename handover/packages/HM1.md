# AD1 and HM1: living layers in the air, and the Hail Mary fan pack

Design: "Jungle drop and golden shot", sections 10.8 and 10.9 (project files), cards 1 and 2 only. Ruling: `handover/decisions/0020-rulings-during-the-build/2026-12-25-hail-mary-fan-pack.md`.

## AD1, general

- `weather_blooms`: a pack hangs a coloured, patchy layer in the air of any world that holds its gas. Fields: `gas`, `optical_depth` at `at_share`, `at_bar`, `width_ln_p`, `cover`, `colour`, `particle_radius_um`. Every pack's rows count. No base pack has any.
- The Chart drew haze as if it took no light, so a dark layer brightened a world. It now takes the light its colour says, by the same rule True uses (`addAbsorbing`, `packages/renderer/src/weather.ts`).
- Organic haze now needs methane at a tenth of the carbon dioxide or more (Trainer et al. 2006; Haqq-Misra et al. 2008), so a world of carbon dioxide with a little methane is not a Titan.
- A pack's `systems` (base-sol's sheet shape) are offered under Make a system, "From your packs" (`packSystems`). They enter as authored.
- True thins the gas drawn in front of a layer that hangs at a height (`gasInFront`, `packages/renderer/src/true-air.ts`), so eight bars of blue air no longer cover a layer at a fiftieth of a bar.
- A pack's ships are listed in the Shipyard after the stock ships (`packShipDesigns`) and open there.
- Postcards: a world's card keeps the date of the weather that was on (`ViewChoice.weather`) and its front is drawn with it, on the live globe and on the card alike (`packages/views/body/src/day-weather.ts`). A ship's card was drawn 360 px tall and stretched to a square, and had no background; both are put right (`photograph-build.ts`).
- The globe put its old sharp picture back at rest on a slow GPU after its weather changed (`restStep`, `packages/renderer/src/stage/stage.ts`).

## HM1, the pack

`store-packs/hail-mary`, written by `scripts/build-hail-mary-pack.py`: Tau Ceti with Adrian, 40 Eridani with Erid, Taumoeba and Astrophage, the Hail Mary and the Blip-A. See its README for where it parts from the book.

- Fuel for the book's times comes from the relativistic rocket: 41,487 t and 798,328 t.
- The book's figures came from published summaries, not the book. Astrophage's grain mass is from memory. Both are marked authored in the pack.
- Not here, by plan: the ships extended and turning together, the meeting, the dip, the dated flights. They wait for ship states on screen.
