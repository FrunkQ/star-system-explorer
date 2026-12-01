# Status: picture quality of worlds (track PQ)

Owner thread: "Investigate why worlds look blobby" (Fable, the guide; 30 Nov 2026). Asked by Alex on 29 and 30 Nov:
the photo-matching sheets were "a bit potato blobs", "the renderer and improved graphics up to priority", and a Fable
instance "to guide us". This file is the diagnosis, the ordered plan and the review record. Only this thread edits it.
Builders take one package each and keep their own package log; the guide judges each result against the named
reference photo and writes the verdict in the table.

Pictures: today's build in project files `sse4/handover-screens/MATCH2-screens/today/` (21 worlds, main of 29 Nov,
RTX 4070), three-way sheets in `MATCH2-screens/sheets/`, references in `sse4/match/<id>/`, the 25 Nov round in
`MATCH1-screens/`. The shoot itself belongs to the thread "Match Solar System renders to real photos" (MATCH1).

## 1. How this was checked

The kernel on main (255d0f7c) was run on the catalogued Solar System, and for all 42 bodies the surface record, the
six level-0 tiles and (for eight worlds) the weather field were read and printed. So each line below says which of
three things is true: the physics fact is missing or wrong, the fact is there and does not reach the picture, or the
renderer does not draw it. Colours on screen were read from today's shots. Nothing here is from the live site, which
is older than main.

One finding about the shoot before the worlds: today's planet shots are about 120 pixels across (the shooter did not
zoom on planets), and several moon shots are so close that only a limb is in frame. They are good enough to read
colour, not detail. Detail has to be judged again once PQ1 exists.

## 2. What is wrong, world by world

| What Alex sees | Kind of gap | The cause, as found |
|---|---|---|
| Mars is grey and moon-like, not rust | data sheet, then renderer | The kernel does say Mars is rusted (stain `ferric-oxide`, 100%, material `mgs-1`). The stain's colour is worked out from the sheet row `mgs-1`, whose absorption is the same at every visible wavelength (k about 0.0003 from 400 to 700 nm), so the worked-out hue is neutral. Under the stain the ground is drawn from Apollo lunar soil rows (`ground-rows.json`: regolith and sediment both read `lunar-soil-mature-highland`, basalt reads lunar mare). So Mars is drawn as the Moon with a colourless coat. The stain line is also not said in the system view's note. Deduced from the row and the code; the picture agrees. |
| Icy moons are bright white (Callisto, Ganymede, Rhea, Europa) | fact not reaching the picture | The kernel gives each sample its own albedo: Callisto 0.19 to 0.93, mean 0.24; Ganymede mean 0.27; Rhea 0.26; with bright fresh spots. The picture ignores it. `sampleColour` (ui-contract globe.ts) uses `ground_rgb` when it is laid, and `withGround` lays ice from the pure `h2o` row whatever the tile's albedo. The same holds for rock: brightness comes from the sheet row, never from the kernel's number. |
| Titan is blue-grey, not orange | renderer, and one wrong physics fact | The kernel does give Titan an orange haze (colour 0.85, 0.55, 0.25, optical depth 9.6) and a tholin stain at 100%. Two things hide it. (a) The air's rim in system True is Rayleigh only (VP-A3; hazes were left to VP-A5, never built), so 1.5 bar of nitrogen draws a blue shell; and the haze's colour over ground is dropped (true-air.ts, one alpha, in the fudge register). (b) The weather gives Titan a methane thunderstorm deck over every cell (cover 1.0, optical depth 27, about 28,900 lightning strokes per km² a year). Real Titan is about 1% cloud. That white deck sits under the haze. |
| Venus is grey-white, "no clouds" | mostly right; renderer and band | In visible light Venus is nearly featureless, so no cloud pattern is correct. The Mariner 10 picture is ultraviolet. The kernel gives a full sulphuric acid deck and a cream haze (0.95, 0.9, 0.6, optical depth 0.3); the cream is lost the same way as Titan's orange, and 92 bar of CO2 draws a blue rim. The cloud pattern needs the Ultraviolet band, which system True does not draw yet (one lens LN2), and an ultraviolet absorber in the weather. |
| Io is grey and cratered, no sulphur, no volcanoes | physics (heat), then the same renderer gaps | Heat flow 0.43 W/m² where 2 to 3 is measured, so sulphur coats 21% and the regime is stagnant lid; the ground under it is lunar rock at albedo 0.11 where Io's measured geometric albedo is 0.62. Heat flow is the parked HF work (1 Dec). Today's Io frame was shot before its surface had been read, so re-shoot before judging the 21%. No SO2 frost or red sulphur rows on the sheet (TRUE4 part 2, open). |
| Europa is plain white, no brown lines | physics missing | Tiles are one material (ice) at albedo 0.935 everywhere, no stains. There is no stain for ice darkened by radiation and salts, and no cracks at tile level (`ice.cracks` is a ladder layer that waits on facts). Measured geometric albedo is 0.68. |
| Pluto is tan with no heart | physics missing, and a question | Tholin 100% over ice is drawn. No nitrogen or methane frost comes from the climate's exchange, no haze in the weather. The heart (Sputnik Planitia) is one particular basin: physics can give "a basin filled with nitrogen ice", not that one in that place (question 4). |
| Dark patches are uniform round splotches (Mercury, Mars, Io, Moon) | physics shape, then drawing | They are the kernel's lava plains: basalt laid as round patches, each one flat tone, with a hard edge. Lava ponds to a level, so its edge should follow the ground's own contour inside its basin. The natural-outlines roughening (`naturalDirection`, `naturalEdge`, `sampleNatural` in ui-contract globe.ts) is already applied in True, but it moves an edge by at most 0.42 of one cell and a face is 256 cells across, so it softens steps and cannot break up a 500 km disc. |
| No bright ray craters, craters read as soft dimples | physics value, drawing | Maturity is 255 of 255 almost everywhere (Mercury mean 254.997, Moon 252.9), so the fresh-to-mature blend never shows fresh ground. Ground colour is then blurred over two cells (`softenGround`). |
| Phobos is a smooth ball | fact not reaching the picture | `trueLook` draws a small body's own figure when it is given one and the system chart passes one when it has it; for Phobos none arrives. Not traced further. Styx, Nix, Kerberos and Hydra have no surface at all ("4 of 42 drawn plain"). |
| Moon too dark | right as physics; a camera choice | The kernel's Moon is albedo 0.13 (measured 0.12). Beside a 0.3 Earth in one exposure it is dark; photographs of the Moon alone are exposed for the Moon. Not re-shot today. See question 3. |
| Jupiter's bands are even orange stripes; "one cloud material has no colour" | data sheet | Ammonium hydrosulphide and hydrogen sulphide ice have no colour on the sheet and are drawn white (TA3 waits on MP33 and W10a). Stirred clouds are in draft PR 739. |
| Uranus and Neptune are a dull blue-grey | probably right | Both now take their colour from methane (TA4). Voyager's deep-blue Neptune was a stretched picture; recent reprocessing shows the two planets close in colour (Irwin and others 2024, from memory, to be checked on 1 Dec). Judge again at a proper size. |
| No aurorae | merged for two views, stuck for the third | On main the Body globe and the Land screen draw aurorae (PR 469 lineage; `gpu-aurora.ts`, `gpu-aurora-sky.ts`). The system view's True does not: that is PR 659, green on 28 Nov, never merged, now 245 commits behind main with one conflict (`SystemChart.svelte`). The Body globe needs a press ("Draw Earth's surface") and daylight drowns the oval, so in practice nobody sees one. |

Also found, for their owners: Mimas has a heat flow of 0.33 W/m² and a 16% sulphur coat (heat flow thread); Earth's
ground carries a 100% rust stain (stains thread: is every continent meant to be rust-hued?); Mars has no dust in its
air and Pluto no haze (weather); water, ice cover, hydrocarbon and magma colours are typed in `sampleColour`.

## 3. Status notes that say more than the picture shows

- `status/true-surface.md`: "the default Solar System has no Enceladus, Io, Europa, Titan, Triton or Charon yet" and
  "Titan and Triton have no catalogued air". Stale: base-sol has all six, and Titan has its air.
- `status/true-surface.md` TRUE4 part 1 "done ... Mars rusts (100%)". True as a kernel fact; the picture is grey.
- `status/true-air.md` TA3a "Titan's haze turns orange", merged. Not orange in system True today.
- `status/detail-ladder.md` VP3 part 5 "bare ground in its measured colour ... on for every world". The measurements
  are lunar soil, on every rocky world.
- `packages/MATCH1.md` lists Venus as a match. It matched a white ball; the cream and the rim are still wrong.

## 4. The plan, in order

Small packages, biggest visible win first. "Judged against" names the folder in `sse4/match/`.

**Order from 1 Dec 13:40 (Alex): physics first, in turns.** Kernel packages go through the core golden lane one at a time, the unparked heat work (HF4b.2 with HF7.1) next after PQ7; drawing-only packages run beside it. The ordered list with a builder brief each is in project files, `sse4/designs/SSE4-next-builder-packages-2026-12-01.md`.

**Postcards are the test tool (Alex 1 Dec 13:42; decisions row `2026-12-01-parity-then-beyond`).** Once a shot can be re-made from a postcard's parameters with no hand-driving (PQ11), every render package ships with the reference postcards it is judged by, and its review is that re-shoot beside the photograph, under each lens that applies. Until then reviews use the hand-made shots as now.

| # | Package | Kind | Done when | Judged against | State |
|---|---|---|---|---|---|
| PQ0 | **Crisp relief without waiting** (Alex's main disappointment, 30 Nov; see section 4A). Finer tiles by a world's size on screen, for every world drawn large, not only the chosen one; nearest face first; the same in Sizes' portraits and on the Body globe; cloudy worlds keep relief under their cloud layer; surface reads stop queueing behind 42 others (audit section 7, controls walk row 13). Baked faces stay inside the existing budget (`BAKE_BUDGET`, least recently used dropped), tiles dropped once baked. | renderer, hand-off | The Moon, Mercury and Callisto show sharp craters catching the light along the terminator within about 3 s of filling a third of the screen, with no press and without being chosen. | `mercury-messenger`, `callisto-colour`, and Alex's own side-by-side (the right-hand globe) | in checks, PR 834 (thread "Show sharp craters on every large world") |
| PQ1 | **Portraits on Sizes.** A third choice beside Readable and Real that gives every world of the system the same disc size in a grid, in True, each at three-quarter light. Sizes already draws every world through `trueLook` (Lineup3D), so this is a layout, not a new renderer. One GPU context, face pictures capped (256 a face in the grid), a pressed world gets the full ladder. Low-power devices draw the grid once as a still, kept in memory only. | view | All 42 Solar System bodies on one screen, each at least 180 px across on a desk, 2 across on a phone; one screenshot replaces the PC shoot. | it is the judging tool | on main 1 Dec (PR 822, c45d9a4c): Sizes, True, Portraits; 180 px a world, 256 px a face; not judged until shot on a GPU |
| PQ2 | **Land PR 659** (aurorae in system True): merge main, settle the one conflict, green, merge. Then check the Body globe draws its aurora without a press. | renderer | Earth's green oval on its night side in the system view; Jupiter's and Saturn's ovals. | `jupiter-webb-aurora`, `neptune-hubble-webb-aurora` (shape only) | first half done 1 Dec: PR 824 (replacing 659) on main at ff3e30c9; what is left is PQ2b |
| PQ2b | **Aurorae, the rest.** (a) Look at PR 824's result on a real GPU. (b) The moons' footprints on Jupiter (4) and Saturn (5). (c) The Body globe shows its aurora as soon as its surface is built, with no press (always a picture). (d) Daylight from the kernel's light door per world, removing fudge `au-true-daylight`. Generated worlds draw only where the kernel gives emission lines (MF9 part 2), which is the light thread's. | renderer | Earth's oval seen on Alex's PC; Io's spot and tail on Jupiter. | `jupiter-webb-aurora` | not started; (a) goes with the next shoot |
| PQ3 | **The kernel's albedo sets the brightness.** Bare ground's brightness is the tile's own albedo; the sheet row gives only the hue. One rule for rock and ice. Gate: each world's disc-mean reflectance within 10% of the kernel's mean albedo (absolute, seen red first), and a table of kernel mean against the catalogue's measured geometric albedo printed in the log. | renderer | Callisto and Ganymede dark grey-brown with bright young craters; Europa stays bright. | `callisto-colour`, `ganymede-juno` (not `rhea-full`: real Rhea is bright, see PQ12) | on main 1 Dec (PR 828, 59584dda); not judged until shot on a GPU |
| PQ4 | **Haze in the picture** (VP-A5 for system True): the weather's aerosols in the air shell with their colour and depth, and their colour carried onto the ground's light. Removes the fudge row for the dropped haze colour. | renderer | Titan orange with a soft limb; Venus cream; no blue rim on either. | `titan-webb` is infrared, so the matching thread adds a natural-colour Titan; `venus-mariner10` for the disc only | **On main 1 Dec** (PR 838, c2de462d); not seen on screen, Titan's rim and the ground under its haze are the things to judge; Venus keeps a blue rim until the weather's deck height is right (PQ5) |
| PQ5 | **Titan's weather.** Find why every cell holds a methane thunderstorm deck and correct the rule's cause (never a cap). Also the decks' heights: Venus's sulphuric acid deck tops out near 13 km where the real cloud tops are near 65 to 70 km, so tens of bar of clear air sit above it and draw a blue rim (found with PQ4, 1 Dec). | physics (weather) | Titan about 1% cloud; lightning near none. | Titan's card and PQ4's picture | not started |
| PQ6 | **Mars's colour from a measured spectrum.** A laboratory reflectance row for oxidised Martian soil (as MP35 did for lunar soil) for the `ferric-oxide` stain, and the right bare-ground row under it; stains said in the system view's note. Needs the paper search (1 Dec). | data sheet | Mars ochre with darker basalt regions; Earth's deserts tan, not rust. | `mars-viking-global`, `mars-2003-close-approach` | PR 845 in checks 1 Dec (log `handover/packages/PQ6.md`): rust reads mms-2 at the row's own grain size, strength from the rock's iron (`sse.surface.rust_iron_share`); from the sums Mars regolith (149,105,84), plains (100,70,55), Earth tan (161,128,106). Not seen on screen. Left: the ground under the rust is still lunar soil rows (no Martian ground spectrum reached), so Mars is only as bright as lunar highlands |
| PQ7 | **Lava plains follow the ground.** In the kernel a plain floods its basin to a level, so its edge is the terrain's contour and its tone varies with age. Then one shared roughening for every edge (coasts, ice, plains, frost), which is the existing natural-outlines step given a second, larger scale keyed to the feature's own size. The roughening takes one number, its roughness (Alex, 30 Nov): low for a coast, higher for a lava or frost edge, high enough to turn a circle into an abstract shape for rubble and small bodies. It is set per use in data, keyed on place, never on time, and it moves no fact: each cell keeps its own side at its centre. Changes goldens. | physics, then drawing | No circular patches on Mercury, the Moon, Mars or Io; maria with bays and islands. | `mercury-messenger`, `earth-and-moon-galileo` | in checks, PR 843, in the golden lane after PQ12; the guide asked for the radial spokes to be settled first (review, 1 Dec) |
| PQ8 | **Small bodies as their own shapes in system True**, and the four that have no surface. | hand-off | Phobos a cratered potato, not a ball. | `phobos-hirise` | not started |
| PQ9 | **Fresh ground.** Why maturity is saturated; young craters bright with rays as the weathering block already allows. | physics (weathering) | Ray craters on the Moon and Mercury. | `mercury-messenger` | not started |
| PQ10 | **Ice that is not clean:** radiation-darkened and salty ice (Europa's brown lines along cracks), nitrogen and methane frost from the climate (Pluto, Triton), Pluto's haze. A short design first; papers after 1 Dec. | physics, design first | Europa cream with brown lineae; Pluto with bright frost plains and dark tholin belt. | `europa`, `pluto-colour`, `triton-voyager` | design not started |
| PQ11 | **Reference postcards, shipped.** One postcard per famous photograph at its date and viewpoint, opened live so the user can look around. Needs distance and framing on the pose (one lens thread), worlds turned by date in the system view, and the 1968 date opening. PQ1's grid can show this set. | content, after its systems | Earthrise, Blue Marble and Saturn's portrait reopen at the photograph's framing. | each postcard's own photograph | raised by Alex 1 Dec 13:42 to the render track's test tool: a postcard holds world, date, viewpoint, framing and lens, and "reshoot a photo" re-makes the shot from those with no hand-driving, under every lens. The matching thread is working out what is needed with the lens and framing threads; still waits on their packages |
| PQ12 | **Ice that stays bright.** Found by PQ3 (1 Dec): the kernel's dust lag on old ice (IG1, one lag time for every world) darkens every icy moon to about 0.25, right for Callisto (measured 0.19) and the outer Uranian moons, far too dark for Enceladus (measured 1.0), Tethys 0.80, Triton 0.72, Rhea and Dione 0.70, Mimas 0.60, Pluto 0.52. The lag has no resurfacing term: plume fallout and E-ring grains, seasonal frost from a thin air, a young surface. Give the lag its loss terms from facts the kernel already has (plumes, ring grains met on the orbit, the climate's volatile exchange, surface age), never a per-moon number. Gate: kernel mean albedo against the catalogue's measured geometric albedo for all icy moons, table in the log, Enceladus over 0.8 and Callisto under 0.3. Changes goldens. | physics | Saturn's inner moons bright, Callisto still dark, with one rule. | `enceladus-cassini`, `rhea-full`, `triton-voyager` | **On main 1 Dec** (PR 837, log `handover/packages/PQ12.md`): kernel albedo Enceladus, Tethys, Dione, Rhea 0.98, Callisto 0.24, Uranian moons unchanged. Not seen on screen. Left: plumes vent from Mimas not Enceladus (heat flow, HF6); Saturn's inner moons 0.98 against 0.60 to 0.80 measured (impure ice, PQ10); Triton and Pluto about 0.26 until nitrogen frost exists (PQ10, fudge `pq12-frost-source`) |
| PQ13 | **Giants that look stirred, with their storms** (Alex, 1 Dec: "we need the cloud stirring, no storm on Jupiter"). In order: (a) trace why the system view's Jupiter shows even stripes when the note says its storms are drawn from the weather's cells (12 patches): are they too small at a disc's size, too low in contrast, or lost at the 128 by 64 face; (b) land the stirred still, draft PR 739 (WS5d), untouched since 28 Nov, with WS5 and WS5b, so the stirred face is what every view shows at rest; (c) the Great Red Spot's size and colour from the kernel's storm, which has had no owner; (d) the cloud colours the sheet lacks (ammonium hydrosulphide and hydrogen sulphide ice are drawn white; TA3, MP33, W10a). | hand-off first, then renderer, data sheet | Jupiter with turbulent belt edges, festoons, a red oval a sixth of the disc wide in the south, white ovals; Saturn butterscotch with soft bands. | `jupiter-marble`, `jupiter-great-red-spot`, `saturn-portrait` | thread "Draw Jupiter's storms and cloud colours" started 1 Dec; (b) is the stirred clouds thread's |
| PQ14 | **An honest night side** (found by the aurorae builder, PR 851; shots `PQ2b-screens/sys-eye-crop.png`, `sys-long-crop.png`). (a) True lights every night side with a fill lamp that is not a fact (`gpu.ts` `lamps.ambient` 0.04; `canvas.ts` 0.03), so Earth's polar ice shows as a flat grey disc with a hard edge at the ice line. Replace it with the light that is really there, through the exposure: the parent's or moon's reflected light (earthshine on the Moon, Jupiter-shine on Io) from the same albedo and geometry the day side uses, then starlight; at Eye exposure with a sunlit limb in frame that is black. Illustrative views (Wireframe, charts) may keep a fill, named as such. (b) Find what draws thin black loops and lines over Earth's ice and night side in the surface texture (outline or contour artefacts) and remove the cause. | renderer; hand-off for the reflected light | Earth's night side in Eye is black bar aurora, lights and lightning; in Long the Moon's night side shows earthshine at the right level against its day side (about 1e-4); no hard-edged disc at any ice line; no black loops on ice by day or night; no fill constant left in True. | `sse4/match/earth-and-moon-galileo`, `apollo11-earth-over-moon`, `saturn-shadow` | (a) PR 853 in CI 1 Dec: fill lamps out of True (system view 0.04, Body globe night term 0.002, canvas 0.03), illustrative styles keep a named fill; earthshine waits on the light door (LD2/SH3 planetshine, shade thread). (b) was not drawing: the loops and the disc are kernel facts, moved to PQ15. Log `handover/packages/PQ14.md` |
| PQ15 | **Ice and snow edges from the climate** (found by the PQ14 builder reading Earth's level-0 tiles at the north pole). Two facts are wrong, not the drawing. (a) Thin dark loops: strips of bare ground one to three samples wide, at 0 to 1.7 km, between frozen sea and land ice. In `cover.rs` sea freezes below `sea_ice_k` but land only below `land_ice_k - ice_dry_k·(1 - wet)`, so low coastal land between the two limits stays bare, and with no seasonal snow it is bare all year. Wanted: seasonal snow cover at the picture's date from the same temperature and moisture the ice uses. (b) The sea-ice edge is a perfect circle because `climate.t_at` depends only on latitude and height. Wanted: the longitude terms that are really there (land against sea, ocean heat carried poleward, the season's lag), so the edge wanders as it does on Earth. Fix the cause in the climate; the shared roughening (PQ7) is for sub-cell detail only, never to hide a circle. | kernel physics (climate, cover) | Earth in northern winter shows snow over the northern continents and no bare ring round the Arctic; the sea-ice edge is not a circle of latitude (further south off east Greenland and Labrador, further north off Norway); Mars's seasonal cap grows and shrinks with its date. | `sse4/match/blue-marble`, `earth-and-moon-galileo`, `mars-viking-global` | not started; belongs with whoever owns climate and cover, coordinator to place |
| later | Io (after heat flow lands), the Ultraviolet band for Venus (LN2). | | | | with their owners |

Gallery or postcards first? The gallery is far cheaper (a layout over what Sizes already draws) and shows every world
at once, so it comes first. Postcards are the better test, because they fix date, phase and framing, but they lean on
three unfinished systems. Both ship: postcards as the "real picture" set, the gallery as where they are browsed.

## 4A. Where the crisp craters went (Alex's side-by-side, 30 Nov)

Alex's picture is VP3's own before and after (`packages/VP3.md`, "VP3-moon-old-vs-level2-relief"): the Moon from the
old 128 by 64 picture on the left, and on the right the cube faces baked from **level 2 tiles** with relief normals,
lit from the side. Read from the code on main; a builder should confirm in the browser.

- The relief is still generated and still wired. Nothing was removed.
- It is drawn at level 2 only for **the one chosen world, in the system view, after it has stayed chosen**: 1.2 s of
  settling, then level 1, a 1.5 s pause, then level 2, four tiles a request. VP3 measured 28 s to level 2; with 42
  surface reads now queued on one kernel worker it is longer.
- Every other world, the Sizes lineup and the Body globe stay at **level 0**: 256 samples across a face, about
  11 km a sample on the Moon, a quarter of level 2's detail each way. Craters under about 30 km vanish and the rest
  are dimples. That is today's look.
- Ground colour is then blurred over two cells (`softenGround`), which softens it further.
- The shoot snapped each world within a few seconds, at three-quarter light, mostly small. So it photographed level 0.
- VP3's log says a world with clouds painted on lost its relief until clouds became their own layer (VP-A4 part 1,
  merged). Not checked that Mars, Earth and Titan keep relief today; PQ0 checks it.

So the capability is real and the default path does not use it. PQ0 makes it the default.

## 4B. What Alex named on 1 Dec, and where each sits

After the round 2 sheets ("not there yet"). Nothing drawn in round 2 includes any PQ work: it is main of 29 Nov.

| He named | Package | State on 1 Dec |
|---|---|---|
| Cloud stirring | PQ13 (b) | draft PR 739, stalled since 28 Nov |
| No storm on Jupiter | PQ13 (a), (c) | not started |
| Planets the wrong colour | PQ3 (brightness), PQ4 (haze), PQ6 (Mars), PQ12 (bright ice), PQ13 (d) (giants) | PQ3 in checks (PR 828), PQ4 written, the rest not started |
| Splotches too even | PQ7 | not started |
| Soft craters | PQ0 | in checks (PR 834) |

Ready for a builder now, biggest visible win first: PQ13, PQ7, PQ6 (the paper search is back), then PQ5, PQ12,
PQ8, PQ9. PQ7 and PQ12 change goldens, so they take the lane one at a time. The next shoot is worth doing once PQ0,
PQ3 and PQ4 are on main; new ideas from the guide come after that shoot, not before.

## 5. Questions for Alex

1. Decided by the coordinator under Alex's priority ruling (30 Nov): PQ1, PQ2 and PQ3 then PQ4 have builders; PQ5 follows.
2. Mars's red needs a measured spectrum, and paper search returns on 1 Dec. Wait the one day (recommended), or put an
   unverified row in now?
3. The Moon is as dark as the real one. Add "expose for the framed world" as a labelled camera choice, with the one
   lens work? Recommended: yes; never brighten the Moon itself.
4. Physics gives each world the right kinds of features, not the real map: no Sputnik heart, no Syrtis Major, no real
   lunar maria. Do we want measured maps for the real Solar System, as a catalogued layer like measured air (one small
   map a world, a few megabytes in all)? Recommended: yes, later and optional, after PQ3 to PQ7, because the mechanisms
   must look right on invented worlds first.
5. Answered 30 Nov: the comparison is VP3's Moon at level 2 (section 4A, package PQ0).

## 6. Reviews

Each row: date, package, the builder's pictures, verdict (good enough or not, and why).

| Date | Package | Seen | Verdict |
|---|---|---|---|
| 1 Dec | baseline | `MATCH2-screens/today2/` and `sheets2/`, main dd1ac104 (29 Nov), each world alone at about 80% of the frame | The before picture for every package. Confirms section 2: round one-tone maria on the Moon, Mercury, Mars and Io; white Callisto, Ganymede and Europa; Titan and Venus pale with a blue rim; craters as dimples. Neptune, Triton and Pluto frames failed and are discounted. |
| 1 Dec | PQ7 | the kernel's flood maps, `PQ7-screens/kernel-plains-moon-mercury-mars.png` (not True) | Shape good: ponded plains with bays, no discs. Not yet good enough: thin straight spokes run out of several plains (single bearings of the 48), every plain is one flat tone, and Mars's basalt share (about 45% by eye) has no measured figure beside it. Asked the builder to settle the spokes before the goldens are blessed. |
| 1 Dec | PQ7 (second) | `PQ7-screens/kernel-plains-moon-mercury-mars-v2.png` (kernel map, PR 843) | Accepted for shape: spokes and needle gone (flood now spreads over a polar grid), Mars reads as flooded lowland. Left, not blockers: small plains on the Moon and Mercury are still smooth ovals (the shared roughening must break them in the picture); one tone is honest (maturity saturates; titanium is not carried); shares Moon 9.9% against about 17%, Mercury 8.2% against 27%, Mars 50% belong to the melt-production package. Final verdict waits for the GPU shot against the Moon near side. |
| 1 Dec | PQ1 | `PQ-portraits/sol-portraits-4070.png`, main c45d9a4c, RTX 4070 (PQ0, PQ3, PQ4 not in it) | Good enough as the tool: every world side by side at one size and one light, and it shows the gaps at a glance. This is the baseline for PQ3 onward. Faults to fix: (a) at device scale 2 the canvas passes WebGPU's 8192 limit and every globe is blank; (b) surfaces stopped being read at 38 of 43 after 15 minutes, one every 25 to 35 s; (c) arrow keys do not turn the camera. What it shows: Europa, Ganymede, Callisto, Saturn's and Uranus's round moons, Triton and Charon are one featureless white; Venus white; Mars grey with round discs; Jupiter and Saturn the same orange stripes with no storm; Uranus and Neptune the same blue; Pluto plain yellow; Io olive; small moons smooth lozenges. |
| 1 Dec | PQ2 | `PQ-portraits/earth-night-long.png` and `earth-night-eye.png` | Good enough in Long: a clear green oval round the pole on the night side. Not finished: the oval is one even fuzzy ring with no brighter midnight side and no structure; in Eye a flat grey disc with a hard edge sits where the oval is and thin black loops are drawn over the ice and night side; the aurorae builder showed both are the night fill lamp and the surface texture, not the aurora, so they are PQ14. The even ring goes to PQ2b (PR 851), where moon footprints are deferred: the kernel gives each spot only a latitude. |
