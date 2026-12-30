# TV12: engines burning in space

Thread "Show ship engines burning in space", 27 Dec 2026. Built on PR 1397 (AT1). Any ship's engines burn in True, by eye and in infrared.

Alex, 27 Dec: "the shot os the beetles leaving the speeding hail mary with their engines firing will be a cool shot before a turn and burn to
leave the scene and closeout".

## Built

- **Which engines burn, and when** (`crates/sse-nav/src/push.rs`, `flights.rs` `flying_json`). `ships_at` gives a craft under way `near` (beside a
  world while inside its hold, else the star) and `burn` (how hard, and the way it is pushed). Steady thrust is read from the course; a short
  burn is timed by the ship's own thrust. A new kind of course answers in `push_at`. Nothing is kept: it follows from the log and the date.
- **What each engine shines with**: six blocks, `sse.jet.*`, and a table of exhausts in the parts pack (`palette.jets`, from
  `scripts/base_parts_jets.py`), run by `crates/sse-nav/src/jets.rs` and answered as `ship_sums` `jets`. A drive of light is a part with a
  `beam_um` figure. What is not known gives nothing, so nothing is drawn.
- **The drawing** (`drive-light.ts` numbers, `gpu-drive-light.ts` picture, two calls in `gpu-space-built.ts`): bell, throat, face, a plume only
  where grains or lines shine, a point once small, and light on its own hull and its neighbours. A beam is seen only from inside it.
- **A flat-sided engine** (the Kittiwake's pod) is measured at its own nozzle (`nozzleOf`, and `bell` in `jets.rs`), which is drawn hollow, so
  its glow lies inside it. The first look on the PC found a ring of light round a closed plate.
- **Air**: `JetInAir` holds a jet to widths given in metres, for the takeoff film's thread. None given is a vacuum.
- **Infrared** (`gpu-space-heat.ts`): hulls glow by the heat they take in, on the worlds' own grey scale.
- While it burns a craft's nose points where it is pushed, whatever heading it was told; worked out as it is drawn, never written.

## Checks

`push.rs`, `jets_tests.rs`, `flying_burn_tests.rs`, `packages/renderer/test/drive-light.test.ts`, and `engines-burning.e2e.mjs` (all True, so
on the PC's list). `flying_tests.rs` changed on purpose: a craft clear of every world is now beside its star, where it had no place.

## Not done, and known

- Stand-ins: the fudge rows `F-TV12-*`.
- A torch leaves from rest against the star, not with its world's speed (F-TV2-torch-ends), so its world slides past it as it goes.
- Two ships with a line out between them must not take a burn's direction: to do with AT2's line.
- A ship between the stars has no `near` yet.
- An Astrophage drive's stray light would heat a hull near by past melting. Infrared shows it white and nothing melts.

**An engine with a form of its own (27 Dec).** Joined with the historic craft, Apollo's glow stood inside a bell of another shape, dark from the side, with a hole for a throat. A burner now takes its bell from the part's form (`part-form.ts` `bellIn`), and an engine whose gas is not known shows its hot wall through the throat. The kernel still works the wall's heat out from the part's plain shape.

**Each part's own heat (28 Dec, TV12a).** Alex, 27 Dec: "blues and greens for lower colours - eg tanks cold against engine". `ship_sums` now answers
`skins` (`crates/sse-nav/src/skins.rs`): a tank is as cold as what it holds is stored (the sheet's `phases.density_liquid` `at_k`), a cabin as warm as
a base keeps its people, a radiator as hot as the heat it sheds. No new physics block: it reads data and rules. The picture then settles each pixel,
`σT⁴ + uT = light taken in + u·T within + heat shed` (`wallHeat`, and the same sum in the shader). A pale coat takes in less sunlight, so starlight is
drawn as red light and a world's own heat as blue, and only the red is held to the coat's colour. A tank in full sunlight shows a warm skin, since its
foam keeps the cold in: the blue shows on its shaded sides. Tests: `parts_keep_their_own_heat_or_cold`, `space-heat.test.ts`. Pictures: project files
`sse4/handover-screens/TV12-screens/part-heat/`. Fudge rows F-TV12-hull-heat and F-TV12-kept-within. `tests/golden/areas/ship-sums.jsonl` gains `skins`.

**Infrared drawn soft (28 Dec).** Alex: "make it slightly fuzzy like real ir - hides some of the simple geomeryty not helped with textures". How
fuzzy is a real camera's: light at 10 µm spreads at an f/8 lens, and 240 lines of detectors are smoothed over (`infraredSoft`, about 2 pixels'
sigma in a picture 900 high). One more blur in the shared finish (`soft`), over worlds and ships alike; with no `soft` it reads one empty point.
It is a share of the picture's height, so a 4K film is as soft as a small window. Fudge row F-TV12-infrared-soft.
A hot point counts for sixty of what is round it (`HOT_COUNTS`), so a distant engine blooms where a plain blur put it out.

**After the look on the PC (29 Dec).** On the RTX 4070 a warm strip along the hull flickered and a far ship went brown. The bloom had counted any
yellow or orange pixel, sunlit slivers thinner than a pixel among them. Now only engines and stars bloom: a hull's infrared colour is written with no
cover (alpha 0), which the finish reads as "not an engine". Engines count for more than they did, so a far ship is orange-red at its engines.

**Averaged as light (TV12b, 29 Dec).** The second look found the far ship orange-red in the first frame or two and greyish pink after. The mark above was
no light: at rest the finish keeps a mean of shifted frames, the mark was averaged with them, and its fourth power fell to nothing. Now an engine or a star is
written sixty times over its key's colour (`heat-ramp.ts` `heatCounts`), every average (edge samples, the mean at rest, the blur) is a plain sum, and the end of
the finish brings what is over full back to full with its hue kept. Over 8 frames of a mean a ship six times off went from (191, 88, 66) to (167, 86, 71)
before, and stays (228, 80, 55) now. The alpha 0 mark and the blur's own weighting are gone. Trap: anything decided from a pixel by a threshold or a power
before an average will change as the average builds; write it as light and decide at the end.

**A picture at rest starts afresh only for what it draws (TV12c, 30 Dec).** On the RTX 4070, paused and still beside a ship, the picture left its rest
every two to four seconds, in visible light too, so in infrared a far engine went between orange and salmon and a hull's edge between two widths. Worlds'
ground, clouds and air are read in the background for the whole system, and each read hands System3D a new map of them all; its scene read the maps
themselves, so it was built again for worlds behind the camera. It now reads what `views/system-3d/src/worn.ts` keeps: the same objects until the
pictures of a world in sight, the colour of a spot in sight, or (in the other bands) the shape of a ball in sight has changed. Beside a ship at Earth with
the background reads forced on, in a minute: 24 builds of the scene became 1 in infrared and 25 became 1 in visible light. "Focussing" now goes by the
ground laid, not by what the last frame drew. Not done: a world in sight whose ground is still coming in does start the picture afresh, as it must.

Seen on the RTX 4070 (30 Dec 2026, 197b8bd3a2), paused and still beside a ship: infrared stayed sharp for 29 to 30 s of 30, a hull edge that had jumped by
26 to 60 of 255 did not change at all, and a world turned into view had its own ground in the first picture. In visible light 2 to 4 restarts were left in 30 s
just after opening, as worlds were read for the first time (`figures` takes in every world, in sight or not). Left: each comes once for a world, not for every finer read.
