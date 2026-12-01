# MATCH1: test shots against famous pictures

Owner: renderer thread. Asked by Alex on 25 Nov: "make the postcards and compare them against famous pictures and see
if they match... and if false coloured, should we have similar view options to match". This package depends on PC2,
the still of any True view from a pose (postcards design, accepted 25 Nov). Until PC2 lands, the poses below are the
plan, and nothing is drawn yet.

How each test works:
1. A postcard is made at the pose and date of the real picture, in the band that picture used.
2. It is set beside the real picture, which is opened from its link. The real image is never copied into the repo.
3. The postcard's back says what differs, using its "Why it looks like this" lines.

A match is judged by eye, in three parts:
- **Where things are:** the terminator, the limb, the rings' tilt.
- **Colour family:** for example, the blue of the oceans and the brown of the land.
- **What the picture shows that the postcard can't.**

A miss becomes a fudge row, or a package for the owning thread.

Credits travel with each link. Every image below is a NASA, JPL or ESA public release. Before anyone reuses an image,
check each agency's media-use page; for now these are references only.

## The list

| # | Picture | Where to find it | Our pose | Band and options | Today |
|---|---|---|---|---|---|
| 1 | Earthrise, Apollo 8, 24 Dec 1968 (NASA, Bill Anders) | NASA image AS08-14-2383 | Lunar orbit about 110 km over the Moon's far-side limb, Earth on the horizon; System True, Earth frame, Moon close-up (CU1) | Visible, Eye | Pose possible with CU1; the Moon's ground is soft until the detail ladder's deep tiles (VP3 part 4); Earth's clouds come from the climate thread |
| 2 | The Blue Marble, Apollo 17, 7 Dec 1972 (NASA) | NASA image AS17-148-22727 | About 29,000 km from Earth, Sun behind the camera (full phase), Africa and Antarctica in view | Visible, Eye | Pose possible; the land's colours come from the data sheet. Needs the date to set Earth's turn: the system view does not spin worlds yet (fudge row "The close-up's floor and tilt") |
| 3 | The Pale Blue Dot, Voyager 1, 14 Feb 1990 (NASA/JPL) | JPL Photojournal PIA00452 | About 6 billion km out, 32° above the ecliptic, looking back past the Sun | Visible, Long exposure | Earth is under a pixel, so it tests the finish's glare and Real scale's point-of-light floor. The real picture's sunbeam streak is scattered light in the camera's optics: a lens effect, off by grade (design section 3) |
| 4 | "The Day the Earth Smiled", Cassini, 19 Jul 2013 (NASA/JPL-Caltech/SSI) | JPL Photojournal PIA17172 | In Saturn's shadow, the Sun eclipsed, with the rings backlit | Visible plus a long exposure; their mosaic is a composite of colour filters | Needs forward scatter in the rings (bright when backlit: the E ring and the dusty rings) and the planet's backlit limb haze. Our rings use one albedo and optical depth, with no phase function. **Missing: a ring phase function.** |
| 5 | Jupiter from Voyager 1, 1979, approach mosaic (NASA/JPL) | JPL Photojournal, Voyager 1 Jupiter approach | About 30 million km out, the Great Red Spot near the centre | Visible; Voyager's colour was made from orange, green and blue filters, a natural-ish composite | Bands come from the giant bands thread (PR 477); the Red Spot's place and colour come from the kernel's storms. Fair test of colour family |
| 6 | Pillars of Creation, Hubble, 2014 reprocess (NASA, ESA, Hubble Heritage Team) | ESA/Hubble heic1501a | Eagle Nebula from Earth's distance | False colour: the Hubble palette (S II as red, H-alpha as green, O III as blue) | **Missing:** narrowband line filters as bands. Composite (XO17) mixes our bands, but there are no emission-line bands yet. Owned by the light and nebulae thread |
| 7 | Saturn and its rings, Cassini natural colour (NASA/JPL-Caltech/SSI) | JPL Photojournal, Cassini natural-colour Saturn | Over the lit side of the rings, about 1.2 million km | Visible, Eye | Ring shadows on the planet and the planet's shadow on the rings. Check that both draw |
| 8 | Crab Nebula, multiwavelength (NASA, ESA, CXC, JPL-Caltech) | NASA/Chandra composite releases of M1 | From Earth's distance | Composite: radio, infrared, visible, ultraviolet, X-ray | Composite on every view (XO17, PR 443) is the matching option; needs the pulsar wind nebula's own emission per band (exotic objects thread) |

## The reference pictures (25 Nov)

Alex widened the brief: every world captured close up with decent kit, Webb's infrared planets, Venus, Pluto as the tholin
test, and distant objects. There are 54 references in project files under `sse4/match/<id>/`. Each folder has
`ref.jpg`, a `credit.txt` (credit, source and licence) and a `pose.json` (the place, date, camera, view, the band it
tests, and what SSE4 still needs). `sse4/match/README.md` indexes them with their licences.

- **Visible, the Solar System:** Earthrise, Apollo 11, Blue Marble, Pale Blue Dot, Galileo's Earth and Moon, Mercury,
  Venus (Mariner 10), Mars (Viking, the 2003 approach), Phobos, the four Galilean moons, Io, Europa, Ganymede (Juno),
  Callisto, Jupiter (Juno, Red Spot), Saturn (portrait, northern summer, in shadow, The Day the Earth Smiled),
  Enceladus, Rhea at full phase, Uranus, Neptune, Triton, Ceres, Vesta, comet 67P, and Pluto (the tholin test,
  its blue haze, and Charon's red pole).
- **Infrared (Webb, Cassini):** Jupiter's Red Spot and aurorae, Uranus, Neptune, Europa's CO2 ice, Enceladus's plume,
  Titan through its haze (Cassini VIMS and Webb).
- **False colour and Composite:** Titan, Pluto enhanced, Venus by radar (Magellan), SOHO's ultraviolet prominence,
  Neptune's aurorae.
- **Distant:** Pillars of Creation, the Crab (Hubble and Webb), Helix, Butterfly, the Ring Nebula (Webb), Wolf-Rayet 124
  shedding dusty shells, and M87's black-hole jet.
- **Link only:** the Venera 13 surface panorama. Its rights are uncertain, and Don Mitchell's reprocessings carry his
  own terms, so there is no picture in the folder.

The trailer thread turns matched postcards into side-by-side stills, photograph left and SSE4 right. It never retouches
SSE4's side and checks each licence before publishing.

## View options the false-colour pictures ask for

1. **Emission-line bands** (H-alpha, O III, S II, and the Hubble palette as a preset in Composite). The light and nebulae
   thread, as an addition to the Band list. Without them, nebula pictures can't be matched.
2. **A colour stretch** (each channel scaled to its own range, as mission teams publish "enhanced colour"). Belongs in the
   finish as a labelled option beside Long exposure, with the honesty mark of a composite.
3. **Long exposure** exists for stars (VP2). It should also lift faint diffuse light (nebulae, zodiacal light, aurorae) by
   the same stated ratio: the "lift ratio" item in renderer.md's Next list.
4. **Lens effects** (diffraction spikes, the Pale Blue Dot's streak), as a separate pass, off by default (design section 3).
   This is only needed to match space-telescope looks.
5. **A ring phase function** (forward scatter), to match backlit ring pictures.

## When

- PC2 comes first. After it, MATCH1's first three shots (Blue Marble, Earthrise, Jupiter) need nothing else, and land
  as postcards in project files `sse4/handover-screens/MATCH1-screens/` with a side-by-side note per shot.
- The false-colour four (Pale Blue Dot's streak, Cassini backlit, Pillars, Crab) wait on the missing options above,
  each with its owner.
- If PC2 doesn't fit before the 25 Nov 7 pm London close, this note and the status row carry it to the next account.

## First round of shots (25 Nov)

Eleven worlds of the Solar System were drawn live in the system view (True, Readable, full phase, Long exposure) and
put beside their photographs. The side-by-side sheets and the per-world findings are in project files at
`sse4/handover-screens/MATCH1-screens/` (`MATCH1-findings.md`). The scratch shooter clicks each world's pin, zooms to
3 radii, turns to the brightest face, and hides the overlays while it snaps.

- **Matches:** Venus (pale, featureless in visible light), and Saturn's rings and tilt.
- **Misses, with their owners told:**
  - Every airless rocky and icy body shares one tan palette with grey blob maria. Mercury, Mars, Io, Europa and Pluto
    should each take their own materials' colour (iron-oxide dust, sulphur, water ice, tholin, nitrogen ice) through
    the data sheet's Look up block. Owners: detail ladder and world textures, and the data sheet.
  - Earth's clouds are drawn as zonal bands, and its land is blocky and grey. Owners: climate (clouds), and detail
    ladder and world textures (land).
  - Jupiter is pastel pink with weak belts and no storms, and Saturn is pinkish rather than butterscotch. Uranus and
    Neptune are white-grey where methane should make them cyan and blue. Owner: giant bands.
- **Exposure is not the cause:** Uranus and Mars drawn with Eye exposure look the same as with Long.
- **Not yet shot:** Titan (the shooter didn't find its pin under Saturn), Earthrise, and the false-colour four.

The next round re-shoots the same eleven once those fixes land; the sheets make the before and after.

## Second round (29 to 30 Nov)

Picked up again by the thread "Match Solar System renders to real photos" (Alex, 29 Nov: "Best way to find gaps").
The reference folders and the first round's sheets had dropped out of project files when the account changed; they
were restored from the zips on Alex's PC to `sse4/match/` and `sse4/handover-screens/MATCH1-screens/`. The Pillars
of Creation picture (27 MB) was not in the zips and needs downloading again.

The shooter is now in the repo: `scripts/trailer/match-shots.mjs`. It opens the Solar System on each photograph's
date, picks the world in System True with the HUD off at the picture's exposure, waits for every surface read and
the finish's sharp frame, hides every overlay, brings the world's disc to a set share of the frame, and saves only
the canvas with a json of what was drawn. On AC-ProArt: `--channel chrome --gpu --headed` (the flag
`--force_high_performance_gpu` picks the RTX 4070), against a local build of main; on Windows `scripts/serve.mjs`
needs `--base http://localhost:PORT/index.html` (it 404s on "/").

First shots of main (dd1ac104), on the 4070 at gpu-high: 21 of 23 drawn. Sheets (photograph, 25 Nov, today) are in
project files `sse4/handover-screens/MATCH2-screens/sheets/`, with contact sheets beside them.

- Better since 25 Nov: Earth blue with weather-op cloud; Uranus cyan and Neptune blue (TA4); Jupiter's warm belts;
  Saturn's rings, gaps and ring shadow.
- Still missing: Mars, Mercury and Pluto grey or tan with dark blobs (the stains do not show); Io plain grey (its
  card says stagnant lid, "made of like Earth"); Europa plain white; Venus grey-white, not cream; Titan's haze
  blue-grey, not orange; Callisto bright white; Phobos a smooth sphere (SB3's figure not reached in system True).
  Causes are being traced by the thread "Investigate why worlds look blobby"; owners go to the audit's section 7.
- App faults found: the Solar System never opens with the device clock in 1968 (Earthrise); Vesta has no pin on the
  chart; v4.starsystemx.com served an older build than main on 30 Nov.
- Framing of the first shots was rough (planets small, moons too close, the card over the frame); the shooter was
  fixed the same night (overlays hidden to measure and snap, zoom by the chart's buttons until the disc spans about
  80% of the frame).

Round 2 proper (main dd1ac104, 30 Nov, RTX 4070, gpu-high, every frame sharp): 22 of 24 drawn, raw frames in
`MATCH2-screens/today2/`, three-way sheets in `MATCH2-screens/sheets2/`, contact sheets `MATCH2-round2-planets.jpg`
and `MATCH2-round2-moons.jpg`. Verdicts, by eye:

| World | Verdict | What differs |
|---|---|---|
| Earth | good | blue sea and weather cloud; land detail coarse |
| Uranus | good | pale cyan, plain, as Voyager saw it |
| Saturn | good | bands, ring gaps, ring shadow and tilt right; bands a little pink |
| Jupiter | partly | warm belts; small in frame (its moons widen the measured span); storms not readable at this size |
| Moon | partly | reads as the Moon; maria are round blobs (PQ7) |
| Mercury, Mars, Pluto | miss | grey or tan with blob maria; no rust on Mars (PQ6), no tholin or heart on Pluto (PQ10) |
| Io | miss | beige cratered; no sulphur, no volcanic spots |
| Europa | miss | plain white; no lineae or dirty ice (PQ10) |
| Venus | miss | grey-white, no cream (PQ4) |
| Titan | miss | blue-grey, not orange haze (PQ4, PQ5) |
| Callisto, Ganymede | miss | far too bright (PQ3, PR 828) |
| Enceladus, Rhea, Miranda | fair | white and cratered; Enceladus's tiger stripes and Miranda's coronae absent |
| Phobos, Ceres | miss | smooth spheres, not lumpy (PQ8) |
| Neptune, Pluto, Triton | not judged | framing failed (span 0; Triton's frame stayed Neptune's) |

Causes and owners are the picture-quality track's (`handover/status/picture-quality.md`, audit section 7 item 13).
Next: re-shoot after PQ3 and the stain fixes land, fix the three framing failures, then Earthrise once 1968 opens.
