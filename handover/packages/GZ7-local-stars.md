# GZ7: the Local stars rung, flown through

Alex, 26 Dec 2026: "the transition from galaxy to star group still needs works", and on the names: "the galaxy name stays even
when bigger that the galaxy and then swap to the star name to zoom to that - and the planet name to zoom to that."

Between about 10,000 light years across and the system's edge there was no picture: the rung was declared and held (GZ1), and
GZB1 crossed the gap in one fade. The hold (the star field changing once, CC6) names no particular star here, and
nothing is stored, so when the field changes this follows it.

## What was done
- **One picture from the galaxy to the system's edge.** Galaxy 3D goes on drawing: its light grows and thins out as the real
  stars come up in the same scene, under one light meter. There is no seam between the two rungs to fade over.
- **The stars are the kernel's own** (`renderer/src/way-stars.ts`): `sky_from_here` asked from four places on the way (25, 80,
  300 and 1,200 pc out, to V 5.5) and from the system, with `local_stars` for every star within 20 pc. Joined by address, each
  at its own place, so they pass the camera with true parallax. About 14,000 to 16,000 of them.
- **The target** brightens as the inverse square from a speck to a sun, on a soft spot of fixed size in pixels. Its glare is
  drawn as the finish's own ladder of widths (`finish-glare.ts`), not left to the finish, whose small copies of the picture
  made so small a light swell and shrink by a sixth as it crossed their pixels: the Sun pulsed. Now steady to about 2%.
- **The place** is the system's own star (`star_slot`), not its star cell. The flight goes there, turned by the
  system's own frame, and the system's sky is seen from there (below). A system with no slot uses the Sun's place, where its sky is
  already seen from (it used to stop at the whole galaxy).
- **No turn at the system.** A system lies at a slant in its galaxy. The turn between the two frames is spread over the zoom
  (`slantSeam` in `journey.ts`), and a cinematic path swings about a pole both share at the seam.
- **The square opens** into the page's whole room between 15,000 and 1,000 pc, and the middle moves to the system screen's.
- **The names** (`markGoalAt`): galaxy, then star, then world, each until the next takes over.

- **One exposure, set by the light.** First built as a blend by distance from the galaxy's exposure to the stars'; Alex saw the gas
  go out between 490 and 150 light years: "is it a lens change?", then "should be real physics... more starlight closer = shorter
  exposure = we don't see the nebulae". The galaxy's meter now adds the stars and the target it sees (`wayMeter`). Gas and starlight
  hold steady down to about half a light year; then the target's inverse square shortens the exposure and the gas fades. The
  picture says which of the two sets it. (LT6's `meteredAt` still gets the one reading, so the camera's own numbers follow.)
- **Pointers.** The circle goes as its object fills a third to two thirds of it, by size or by glare; the line and the name stay.
  The closest four of the campaign's other systems get one too, by name, where the table has at least heard of them ("no need
  for random blue star", "only highlight a named star system the GM is not hiding"). A hidden one's star is still drawn, with
  nothing said of it. A players' screen is not sent these names yet, so it points at none. The planets
  keep their names on the system's screen while the marks are on.
- **Found on the PC's graphics card** (27 Dec): two one-frame dark flashes as a star passed very close (one star now counts for at
  most a fiftieth of the gas); pointers at unnamed stars swapping several times a second (gone); a ball of faint stars about the Sun from 3,000 light years (`wayLeast`).
  Then: the inner worlds' names on each other, and Jupiter's on the mark's words (at Real scale a name now waits for room, the
  sun's and the larger worlds' first, or a pointer on it; the mark gives way to the system's own names).
- **It ends at Real scale** ("a realistic dive means the bottom level should probably be real scale"): a zoom from a Readable
  system view (or from the flat Chart, which has no Real scale: then in True) arrives at Real, on the level's own framing from the same side, and stays there. A camera about a world is kept.

The exposure's floor, the clips and the soft spot are drawing choices: fudge row GZ7-local-stars.

## The sky behind a system (second pull request)
Two faults found on the way, both in `sky_from_here`:
- **`dir` ran along the galaxy's own axes**, though the kernel's text, `l_deg` and `b_deg`, the glow map and a system's frame all
  have x toward the galaxy's centre. Stars, galaxies and nebulae stood about 87 degrees round from the Milky Way's glow. Now every
  `dir` agrees with its own l and b (`sky::along`). What needs the galaxy's axes turns them back by where the observer stands
  (`ui-contract/src/sky-axes.ts`): the nearby galaxies, which share the satellites' paths and the web, and the way's stars.
- **A system put at a star was not known by its own address**, so it got the Sun's sky, laid square. It now sees from its star,
  turned by its own frame. The Solar System before it is put anywhere sees from the Sun's place. Its frame is the measured one
  (`frame::of`), as fudge F38 already said; `resolved_system`, the Window and the place chain had been giving it a drawn one.
  Moving a system to another star forgets the skies kept in the page.

## Checks
- `way-stars.test.ts` (new), `journey.test.ts` (the slant seam on both paths, seven rungs), `journey-path.test.ts` (the names).
- `journey.e2e.mjs`: nothing but stars drawn over at least three factors of ten, with and without a star slot. It caught the flight going to the Sun's
  place for a slotted system.
- Frame by frame in the cloud (software drawing), straight and cinematic: project files `sse4/handover-screens/GZ7-screens/`.

**Level all the way down (27 Dec 2026).** The film's proof of the merged zoom showed the view rolled to one side just before
it reached a world, and level again at the end. The line of sight took the shortest arc to the last view while the picture's
up was blended apart from it, which rolls a level picture by up to 12 degrees on the way, and more near the pole.
`aimAt` now goes round the pole and up or down apart, as a turntable does (`roundThePole` in `journey.ts`).

**One even turn (same day).** The proof also showed the camera swing 44 degrees in the last third of a second: every level
was seen from the same side, and the turn to the view the zoom ends on came after the last of them. Where that view is along
the system's own axes, its side is now the good view of the system and the world too, and the turn from the galaxy's good
view to it is one turn (`RungAim.slant`, `turnBetween`, in place of `slantSeam`). In 40 made-up systems the fastest turn fell
from a middle of 33 degrees a second (and single jumps of far more, where the line of sight passed near its up) to 15, with 19
the most. The stars and the system's sky now also stay together through their whole fade; they were up to 8 degrees apart.

**The last picture is the card's own (same day).** A journey aimed at its world's middle and then handed over to the kept view,
which may look elsewhere (a world framed with its star) and through another lens, so the last picture jumped. On the last
screen the pose now goes over to the card's look and lens on the way (`endingOn` in `journey-play.ts`).

## What the film's trial take showed (third pull request)

- **Gas that went out in one picture** (18.03 s). `near-volumes.ts` left a cloud out as soon as its middle passed behind the
  eye, though it still covered half the picture. A cloud beside the eye now hands its light over to the fog as its middle
  draws level, and the fog counts only what lies ahead. The new test fails on the old rule.
- **Nebulae like little balls.** Regions of a degree or less were drawn as round spots or round shells. What a young
  cluster lights is drawn as a cloud longer one way, thick to one side and open on the other (`swept` in `sky-dome.ts`,
  decoration from the region's seed), within the kernel's radius and with its light kept whole.
  Before and after: project files `sse4/handover-screens/GZ7-screens/nebulae-round-and-swept.png` (round left, swept right;
  a long exposure above, the plain camera on an even band below).
- **Two stars where there is one** (26.0 to 27.6 s, found on the PC in the merged code). The system's screen went over to the
  kept view's look while the stars were still fading over it. It now waits until it is seen on its own (`aloneFrom`).
- **Black for about 2.5 s before the system** (23.3 to 26 s, middle of the picture 0 of 255). The star flown to shortens the
  exposure until the gas is gone, and the system's screen then brings its band at an exposure of its own. The gas now stops
  at a faint wash about as bright as that band (`wayGasScale`).
- **"A hidden system is not named" failed now and then** (Kestrel pointed at on the PC). Not a leak: the test read the
  campaign's date as a plain number, up to about half a minute out at the universe's present, so "GM only" could start
  just after the date the zoom asks at. `kernelAsk` now sends dates as bigints and gives them back exact when asked.
- **Hidden on the way.** The names were asked for once, when the stars were ready. They are asked for again at every change
  to the campaign, and a failed answer names nothing.
- **Large soft discs in among the stars.** An on and off test on the PC put the blue ones down to the young star clusters.
  They were 12 pc wide and up to 70, where real ones have half their light within about 3 pc (Brown and Gnedin 2021), so
  they stood as discs and used up the near clouds' budget. They are now as wide as measured, and the budget goes to the
  gas. The pale ones were clusters still in their dust, which now break up into nebulae sooner (0.004 of their distance).
  Before and after, drawn in software: `star-clusters-before-after.png` in the package's screens.

## What the PC's film of the merged ending showed (fourth pull request)

- **Still black from 23 to 27 s.** The wash was put at 0.008 of white, but the finish's tone curve (Khronos PBR Neutral)
  shows light under 0.08 as 6.25 times its square, so it came out 1 of 255. It is now at 0.02, which shows as about 8. The
  test puts it through that curve.
- **Blue balls (13.5 to 14.4 s).** Young clusters again: 2 pc wide and right for their size, but one round bell holding all
  of a cluster's light burns out to a hard ball, and it stayed whole until 6 times nearer than it should, then went to seven
  balls. A cluster now goes to 16 points while it is about a pixel wide (`GALAXY_CLOUDS.cluster`), a point takes 0.15 of a
  cloud's room (`SplitLook.room`), and its stars stop at 4 times white as every other star in the picture does
  (`LightCloud.most`, `LONG_CLIP`).
- **Pale and brown discs (19 to 21 s).** Blue nebulae waiting for their detail: the picture asked for three times the 1,200
  near clouds there is room for, so every kind waited until it was three times larger. Gas now starts at 0.2 of its distance
  and nebulae split 3 and 2 times, not 4. The wait at the end of the zoom is about 2.8 times; one or two faint discs are left.
- **No stars in the last seconds (27.5 to 30.4 s).** The system's own sky was asked for behind every picture of the way, so
  it came after the zoom was over. The zoom now reads it into the app's store in its own turn before it leaves
  (`SkyStore.until(..., soon)`, `readWayStars`).
- **The sky swung round in a second (26.25 to 27.3 s).** The turn to the system's own axes went by the picture's width, and a
  gap crossed in one fade is four factors of ten in a moment. It now goes by how far the zoom has gone as it is travelled
  (`aimAt`, `gone`).
- **The ring came back on the star.** It goes when the star's glare fills it, and that was forgotten once the system's
  screen showed.
- **The planet showed in the middle of its star's glare.** The way in is aimed at the star, and a view framed on the world
  came in on top of it. The camera now goes over from the star to its world between 6 and 1.2 times their distance
  (`OVER_TO_WORLD`, chosen for the eye), the star slides off to its true side (`starAside`), and a view that can only show
  the world comes in after that (`worldIn`). The name goes while the middle of the picture is neither.
  A star out of the picture was not metered, so the gas lit up in one picture as it left: the exposure is now held
  (`wayMeter`).

## The star's slide, slower (with the north fix)

- By the widths alone the star left in a quarter of a second, a jerk after slow and even seconds. Where the last screen can
  only show the world up close, the two now take turns over the fade by time (`TURNS`, `turnsAt`, `starSlides`): the star goes
  off to its true side in about a second, with a soft start and stop, then the world comes in over 0.8 seconds.

## After the graphics card's film of the merged zoom (28 Dec 2026)

- **Blue balls again (13 to 18.5 s).** The clusters flown past never came apart into stars: every kind of near cloud waits
  together when there is no room, and the wait had gone to 90 times. The room went to clouds that are not clusters. A ring
  of the disc with too little young light for one cluster keeps it as a smooth patch, up to a kiloparsec wide at the rim, and
  the patch was still marked "cluster", so hundreds of them asked to come apart, 300 times over. Such a patch is now left
  unmarked (gas, for a ring's glow), and the wait is about 1.5 (`scatter` in `galaxy-light.ts`, test seen red). It showed only
  once galaxies had many faint outer rings (AM2, AM4).
- **The sky's turn stopped dead (27.85 s).** It was even to its last picture. It now starts and stops softly over a quarter
  of its way (`softEnds`, `aimAt`, test seen red).
- **The zoom not getting ready in the app's own universe** was seen on the PC only. The same build of main without a graphics
  card gets ready and goes in the same universe. See the next section.
- **Why (29 Dec 2026, from the PC's journey test on 5f9c01f13).** It passes from Chart and stops where the system was open in
  True: "Zoom in" never came in 4 minutes. In True the system's screen is already reading its sky behind every picture, and
  the zoom's urgent wish for the same sky waited for that slow read, which moves only while nothing else is asked. Mended
  with the ships beside each other (`going` in `sky-store.ts`, BS1 and HM1); the test for it here was seen red without it.
  That this is all of the wait is still to be seen on the PC.
- **Online check "Start fresh" in Firefox, "socket hang up".** Not the zoom: `scripts/serve.mjs` let an idle connection go
  after six seconds, and the test's own read (`route.fetch`) could take it up in that moment. 54 of 1,200 reads timed to it
  failed; none do now that connections are kept open.

## The web's galaxies in a third of the time (28 Dec 2026)

- The zoom's first level waits for the list of galaxies in a 200 Mpc cube. With galaxies fed by the web (GW1 to GW3, AM2)
  that one question went from 4 s to 84 s on the PC, and 49 s on main 7181e8536 (one run each, a busy PC).
- Now 33 s against 90 in the browser's kernel on the cloud machine, and the reply is the same byte for byte (5,148,691
  bytes, universe kestrel). No golden moves. What was done over and over: the lattice points under the web's tide (kept by
  cell, `web::Cache`), the date behind a time (`scale_of_time` starts from Newton and keeps the full halving's last bit),
  the slowing worked out twice a pass (`supply.rs`), and typical galaxies of sizes nobody asked about (`Estimates::later`).
- Half of what is left is the growth of each halo by its laws (`Supply::with_tide`, about 17 s), then the typical galaxies.

## The ride on a real graphics card (29 Dec 2026)

- **The picture stood still for 3.8 s between the galaxy and the stars (WebGL2).** One flush held the graphics process: the
  first draw of the giants' stirred still, a 182,000 character shader, made for the system's screen behind the zoom. Long
  pictures made ahead (the folds, the stirred still, other worlds) now wait while the zoom rides, its stops too, and go on
  when it ends or waits for a level (`riding` in `Journey.svelte`, `backgroundFree` in `settle.ts`). One ride each on an
  RTX 4070: longest gap 3.78 s before and 0.68 s after in WebGL2, 0.74 and 0.70 s in WebGPU; gaps over 0.1 s add up to 7.4
  and 1.9 s, and 5.5 and 2.1 s.
- Open: the same shader holds the picture for 4.2 s just after the ride ends, in WebGL2 only. The 0.7 s left in the ride is
  one world's large material built on the page's own thread.
- Seen in the trial film (1920 wide, Varrow to Ixora): clusters are groups of stars, the sky's turn stops softly. Left: a few
  faint round blue spots at 13 to 19 s, and the picture 3.5% brighter within a few pictures at 15.6 s.

## Stars wide enough for a film (30 Dec 2026)

- A 1920 wide film of the zoom showed an almost empty sky behind Varrow and Ixora and a plain brown haze at 15 to 19 s. The
  stars were there: spots clearly brighter than their surroundings numbered 1,468 at 17 s and 156 to 180 behind the worlds.
  Each was one pixel, since a star is one point of the page across (`dotPx`), so it was lost once the picture was shrunk.
- A film is therefore taken from a small page at many pixels a point (960x540 at 4 is a 3840x2160 picture). The stage drew at
  most 2 pixels a point; while the picture's time is held it now draws up to 4 (`FILM_RATIO`), never past the same largest
  picture. Outside a film nothing changes.
- Filmed so on an RTX 4070 (3840x2160, all 33 pictures): over 800 stars a picture at 15 to 19 s, each a hard square of 4x4
  pixels, and still few from 24 s. A star of more than two drawn pixels is now a soft round spot of the same light
  (`roundDots`), and the long exposure behind a system's worlds fills 600 stars and not 150 (`LONG_STARS`), in the zoom's end
  and in System True alike. That second change is seen outside films too.
- Filmed again: round spots, clear stars behind Varrow up from about 145 to 370 a picture, none twinkles or jumps from one
  picture to the next at 25 to 26 s. It also showed the zoom short of a third of a step at 25.79 s: the clock stopped at the
  edge of every fade and dropped the rest of that step. A step shorter than a third of the fade now goes straight in
  (`journeyStep`); slow devices still stop there first.

## A neighbour galaxy's streaks (30 Dec 2026)

- In the 4K film (Varrow in cell 1199,0,0) a companion galaxy at the right edge was streaked at 25 to 27 s: parallel cream
  needles, all lying one way, across its arms. Every shaped cloud was flattened as seen along the middle of the picture,
  though it was placed in true perspective. Far off the middle the two lines of sight differ, so a disc whose sheet lies
  edge on to the picture's axis had flat cells drawn as needles. Each is now seen along its own line of sight
  (`gpu-light-cloud.ts` `seen`, `lean`), light and plain dust alike. Clouds wide for their distance are left as they were
  (`LEAN_NEAR`): without that limit the galaxy's own near clouds smeared over the view, and the sky was 3 to 5 times too
  bright on one side in the first film of the mend. Checked against the light summed exactly along 60 lines of sight.
  A galaxy's threaded dust is also left as it was: leaned, it drew dark parallel lines at 20 to 21.6 s.
- Found on the way: a companion's disc is laid by our own galaxy's drawing, which gave it our disc's heights in kpc, and its
  few wide cells in many different heights, so small ones were streaked however they were seen. The heights now go with its
  scale length (`heights_rd_kpc`) and its cells stand level (`flat`). Our own galaxy's cells are laid as before.
- Ixora came in over the whole rest of the fade after Varrow had gone, so at 27 s it had about 15% of its light. It now
  comes in quickly as soon as Varrow is out (`TURNS.world`).
- An orange column right of centre at 1.9 to 2.7 s: a crowd of galaxies in the nearby catalogue, each with a flat see-through
  disc round it, 6 page points wide, which added up to solid orange. On a journey those discs are gone (`Nearby.svelte`).
  They were orange because each was coloured as seen from home, through our own disc's dust. The view looks from outside, so
  it now takes each galaxy's own colour (`colourOutside`, from the kernel's dust-free magnitudes).
- Open: from 6.9 to about 8 s the web and every galaxy beyond have faded, and our galaxy and one companion are on pure black.
- One spin for each companion (core lane: moves the sky's companions in `contract.jsonl`). At 28 s that galaxy became an oval
  lying another way: the system's sky rolled its tilt (`cosmos.galaxy.sky.v1`) and the renderer rolled another
  (`keyedSpin`), while the kernel already had the axis its disc turns about (`tails::lean`), used for its tails. The sky
  now tilts a companion by that axis (`seen_tilt`), and the galaxy's light and motion say it (`spin`) for the pictures.
  Galaxies further off have no such axis and keep their rolled tilt.
- Open: the sky picture (1,024 wide) is too coarse for a companion's arms, so it still becomes a smooth oval, lying the same
  way as before.

## The galaxy's north (core lane)

- `sky::axes` called the disc's +z north, but our disc turns anticlockwise about its +z and the real galaxy turns clockwise
  seen from its north. A star at the Sun's distance therefore moved toward l 273 and not l 90. North is now -z, a half turn
  about the line to the centre and not a mirror. The disc's spin, the orbits and the addresses stay.
- The three copies of these axes are now two: the kernel's `sky::axes` calls `sse_sky::glow::sky_axes`, and
  `ui-contract/src/sky-axes.ts` is the twin for the screens.
- Checked against real places (`sky_seat_tests.rs`): Sirius, Vega, Deneb and the Large Magellanic Cloud from their ecliptic
  places through the Solar System's measured frame, and the Sun's own motion toward Cygnus.
