# UF3: the World level in the one frame (21 Dec 2026, thread "Move the World level into one frame")

Design: one render engine design sections 14.2 and 14.5 (the Body page becomes the frame at world depth), 17 (the frame), 18.9 and 18.10 (three styles; 3D folds into Chart), 19.3 (the HUD's World column). Status row: `handover/status/one-frame.md`.

## The picture and the card

- `body` (the Globe, the World level's first way of looking) says `frame: true`. The globe fills the frame's picture: its size is the picture's shorter side less a margin, beside the card when the card is open on a screen 900 px or wider, at most `GLOBE_MAX_PX` (760 px). `size_px` is used only until the picture is measured.
- What was a scrolling page is the info panel (`InfoPanel`, kind World, Moon or Star): first the world's card (`BodyCard`, which the screen's card area held beside the page; `body.gm.json` no longer lists `sse.view.body-card`, since a framed stage draws no card area), then "The globe": the aurora and pencil notes, how it was drawn with the recipe editor under the badge, Take a photograph (the refined still, kept as a postcard as before), the surface in words, the climate's Why?, the planet map, the time lapse and today's weather; then the ring and the energy flow.
- The planet map opens in the picture's place (`data-map-picture`, "Back to the globe"); the globe stays built under it. "Climate zones on the globe" is offered once the climate is read, and ticking it brings the globe back with the zones on its land. Mag still replaces the globe; Composite shows both.
- The Cutaway under the globe is gone from this page: it is the Cutaway way in the level's list, one press away (18.9: cutaway and interior are ways of looking, not styles or sections).
- True is a world in black space across the whole picture: `SpaceBehind` takes a width and height (the field still reckoned across the shorter side, centred on the globe, running on under the card's room), so the stars and the black are the picture's, not a square behind the globe on the paper.
- The frame's words: the surface in words and how it was drawn (or why there is no surface, or the map's line); "Refining…" while the ground is read or the storm faced. Home turns the globe back to longitude 0 at the Seen from latitude and closes the map.
- Scale bar: the globe is seen straight on, so one scale holds across it. The globe runtime reports `radius_share` (the globe's radius as a share of half the drawn square; the GPU frames air, rings and aurora round it, the 2D painter fills it), and metres per pixel is the radius over half the size times that share. None over the planet map or the field's cut alone.
- Time: the World level's time is the campaign's own clock in human time, so the frame keeps the time ruler (or the Play desk's clock) in the time bar's place: `FrameFill.campaignClock`, read by `App.svelte`. The World time bar (hours to days, eclipses and seasons ahead as marks, design 14.9) waits for the time pipeline's happenings read.
- `Stage.svelte`: the old page offsets for the body screen (`inset: 24px 428px 24px 96px`, the phone's page flow) are gone; the framed stage's own rules apply.

## Styles and HUD

- Chart is laid in space (`chartTurns`): the Style chip is True, Wireframe, Chart; a choice kept as 3D is Chart. The globe is round, so Seen from still turns it at every way.
- HUD (19.3, World): Grid and scale rings is the graticule, drawn by the globe runtime from one option (`GlobeRunOptions.grid`, `withGrid` in `renderer/src/recipe.ts`): ticked, it lays the graticule over True and Wireframe as well as Chart; unticked, it takes the survey recipe's own away. The Wireframe scene now draws the plan's graticule in the faint ink. Every other World element says where it is or what it waits for (`hudWhy`): names and your places are on the planet map, moons' paths In space, craft with UR8, landing with UF4. A star's disc draws no HUD elements and says so.

## Tests

- `packages/ui-contract/test/hud.test.ts`: the World column, only the grid drawn, a reason for each other element (never the generic one), the one tick in all three styles, the star. Seen red with `hudDraws` emptied.
- `packages/renderer/test/recipe.test.ts`: `withGrid` adds once, removes, leaves alone, never on words. Seen red with `withGrid` returning the plan unchanged.
- `tests/ui/globe.e2e.mjs`: Tarn's no-surface words on the frame's line, its Cutaway through the level's list; Earth's globe wider than 500 px, the card in the info panel, the words, the scale bar in km, no cutaway under the globe; the planet map in the picture's place, zones on the globe bring the globe back, Back to the globe.
- `tests/ui/cutaway.e2e.mjs` opens the Cutaway way instead of the Globe. `tests/ui/mag.e2e.mjs` reads the band from the frame's chips (`ViewChips` now carries `data-band`, as the view controls do) and finds the globe in the picture. `tests/ui/nav.mjs` `view(page, "Field" or "Sky", …)` opens the HUD chip's tray in the frame, where Field and Sky are.
- Passing locally (Chromium, software GPU): globe, aurora, biosphere, body-pictures, campaign-file, cutaway, free-camera, heat, hold-grounds, known, mag, object-menu, postcards, render, walk, in-space, compare, steer, travelogue, travelogue-play, place, shell, voyage, perf, phone-edit, lenses. `view-controls` fails as on main (its known expected failure, the system screen's HUD box order).
- Phone: no sideways scroll; the card follows the picture in the page and the scale bar sits at the page's foot, as at the other framed levels until UF5 makes the sheets.
- `docs/view-controls.md` regenerated (the World row: 3D folded into Chart, Grid and scale rings drawn one by one).

Left: the world's place names and your places on the globe itself (UR6, with the globe on the one stage); the World time bar; Paths of motion at the World level; the "Diagram" lens of section 20 (it rides with UR6's world summary, since the summary sphere it draws does not exist yet); the BodyCard's own heading repeats the panel's name.
