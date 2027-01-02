# TV11 to TV13, WX7: the film of a landing

25 Dec 2026, part 4 of the jungle drop. Alex's words (golden shot plan 1A): the cuts between views are "a video cut
move", and the user can click between modes most of the time; the green screen is the filled polygon looks with scan
lines and interference; every Wireframe look must work.

## What was built

- **The film is data.** `renderer/src/landing-film.ts` `LANDING_FILM`: nine shots, each a camera, a share of the time and
  the mark that ends it (heating rises, peaks, falls; into and out of the cloud; a height; touchdown). The marks are read
  from the kernel's telemetry, so the same list cuts a landing on any world. A shot whose mark never comes is not in.
- **Five cameras** (Window, Chase, Outside, Above, Ground) and the ship's screen, on a bar at the bottom of the
  picture. Film goes on cutting by itself; any other press holds that view. Moment moves through the flight; Play speed
  runs from stopped through real time to film pace, and never slower than life.
- **The craft** falls base first with its face glowing at balance with the heating, streams hot air, fires its engines and
  opens its parachute (`surface-lander.ts`). Its load shakes the views carried with it, not where motion is reduced.
- **The window** (WX7, `gpu-window.ts`): frame, glow of the entry, drops on the glass.
- **HUD** (`FilmHud.svelte`): Trajectory, a diamond gate every two seconds of watching, and Horizon.
- **A far eye** is drawn over its own horizon (`surface-patch.ts` `eyeLevel`): the sky, air and cloud are about the eye's
  own up, and everything fixed to the site is turned as one.
- **The meter sees cloud** (`ground-weather.ts` `deckSeen`): white cloud no longer burns the picture out, from above or
  below it.
- Players follow the game master's camera and Play speed (`LandingShow.film`).

## Traps

- Heights along the flight are round the curve, never over the site's level plane: 1,000 km out the two differ by 80 km.
- Glowing meshes cast no shadow: mark them `userData.glows`.

- A ship from a pack is built from that pack's own parts, which a seat does not have: `packParts` sends them with the
  ship (`ship_model.parts`). Without them the 17 m Dunlin came down as one plate standing on its tail (27 Dec).
- A tree whose crown holds the eye is not drawn (`crownHoldsEye`), or a camera that sinks with a craft into a jungle
  sees one leaf.
- Cloud goes round its world (`shellPath`): drawn as a level sheet it stood up past the planet's edge as a grey wall.
- Aboard, the ship's own bow wave and flames are the window's to draw, and the green screen draws none of the ship.
- A grid's lines fade before they fill in (`WIRE_COVERS`), and the two filled Wireframe looks fill the near ground, or
  the far ground's sunken edges show through it as solid slabs.
- The CRT looks come with curved glass (Alex, 27 Dec 2026: "for these crt views we have a filter to distort the screen more - they should be adopted by default when CRT mode is selcted"). The first explorer had the filter ("Barrel Warp"), SSE4 did not: its sum is brought over in `ui-contract/crt-glass.ts` and drawn by the browser over anything (`chart-grammar/crt-glass.svelte.ts`), so words and drawings bend with the picture. On the ship's green screen and the players' Phosphor look (theme filter `glass`); one slider, "Curved glass", one choice a device; off with Screen effects or where more contrast is asked for. The boxes on the page do not move, so presses on Phosphor are sent to what is seen (`tests/ui/nav.mjs` `pressSeen`). A postcard of the green screen is not bent. Seen in Chromium on software drawing only.
- A camera held all the way down drifts by the whole film, not by the cut the film would be in (`shotShare`).
- Only True draws what falls. Wireframe and the ship's screen say it (`[RAIN]`, `[METHANE RAIN]`), the Chart shows a sign
  (Alex, 27 Dec, `data-falling` in `Surface.svelte`). Wireframe draws fewer cells, with a slider beside its looks
  (`WIRE_DETAILS`): the baked ground on nodes that stay put as the eye moves (`uStep` in `gpu-ground.ts`), the other
  grids through `coarserGrid`. The craft and what is built show feature edges, filled in the filled looks
  (`gpu-wire-shapes.ts`); before, every triangle was drawn see-through in the chart's ink, which was most of the clutter.
- Once down on a pad the eye stands on the pad (`standOnDeck`): a low craft is hidden from the ground below it.
- The first look on a real card in 4K (29 Dec) found what software drawing at 720 lines had hidden:
  - The page filter that curves the glass has 256 steps, so lines went down in stairs. The ship's green screen is drawn at
    a tube's 1,080 lines and bent per pixel instead (`gpu-tube.ts`). Players' Phosphor screens still use the filter.
  - Half of each Wireframe grid line sank in its own ground. No card offsets a line's depth as it does a face's, so the
    line is pulled nearer in its vertex shader (`matsFor`), and from over 2 km up the picture's depths begin farther off
    (`HIGH_M`): begun 5 cm away, they are over a kilometre coarse at 50 km. True still begins at 5 cm.
  - A glow was read out to three of its widths, so a very bright lamp's was square (`blurReads`, now 4.4). Pairing the
    taps of the first pass, or spacing them wider, puts bars in the glow: only the second pass is paired.
  - Stars showed through thick cloud: a point's light is what comes straight through (`clear` in `deckOn`).
  - A bolt is dimmed with the light it throws when an eye opened for the night is dazzled.
  - The ground camera stands on the pad's far edge, or its bare yard (`standToWatch`), not among the trees.
- The second look (29 Dec) found:
  - Flames under folded engines. The kernel's telemetry stands up to ten seconds apart, and a straight line from no thrust to
    some burned a flame for seconds before the engine lit. `toTouchdown` puts the kernel's own moment of lighting in. The
    ride's lines are one for each line of the kernel's telemetry, so `rideAt` takes that, not the lengthened one.
  - Engines and feet jumped from folded to down. They swing (`BellyShip.onTheWay`), True only; the diagrams' outlines are
    laid once for each state.
  - Dotted grid lines low down: two grounds were drawn over each other. The coarse sheets give way to the baked ground in
    Wireframe too (`givesWay`), and the baked ground's own lines have the same pull as the rest (`lineAt`).
  - Cloud tops close below were a blank sheet: finer lumps (`TOPS_FINEST`). Lamps on the ground shone through the deck:
    `lampsClear` and `pastDrops`.
- A third look on the RTX 4070 (29 Dec) and what it mended. `tests/ui/weather-light.e2e.mjs` measures the shaders marked *:
  - Dark threads in a lightning flash*: a stretch not lit yet was drawn with no light but full cover. In True the channel
    only adds light; in the diagrams its ink covers.
  - Lamps still shone through a thick deck: their own faces (`LanderPaint.glow`) never met the weather. Whatever gives out
    light now comes straight through it (`WeatherGpu.straight`)*, and a lamp's opaque face (`LanderPaint.lamp`) also shows
    what the weather sends back over it.
  - Dotted lines in a band on the ship's screen: the coarse sheets kept a strip at the baked ground's rim, dipped under it
    in True only. Their lines now stop at the rim and their faces dip there too.
  - A dark broken line at the cloud's far edge*: thin cloud seen level hid the sky but was lit by its depth straight down.
    It sends back what its slant does, and passes on what it neither sends back nor lets by. The meter does the same sum.
  - A flickering patch low in the murk was the flood below the dam. Its froth, too fine to make out from there, goes to its
    mean (the sea's too).
  - Near raindrops were broad spindles*: each drew as strongly as the twenty real drops it stands for. Near enough to be
    made out it is one, spread over the lens (WX1-streaks).
  - The star in the glow at the tip of the bow wave and in the middle of the window: streaks told apart by their way round
    all met there. They start a little way out.
- A run slides its own start to where most flashes fall, so two runs had two storms. The log and report.json name the storm's
  second; `--storm-at` with it films another run in the same minute.
- After a jump the canvas keeps its old picture until the first shaders are built (seconds, on a real card). The script waits
  for a picture that is new and has stopped changing (`settled`), and shows each camera the whole way down before it films.
- Film at dawn (`--later-h 18.5`, local 05:49): the fire burns over the night side and the landing is in first light. In
  deep night the camera opens a million times and the cloud looks like day until a flame comes into view. By day, or near
  dusk, the sunlit sea drowns the fire. Slide the start for lightning by minutes, not by most of an hour.
- 4K is a window 3840 by 2160 at a scale of 1: at a scale of 2 the ground may move at one pixel a point even at Full (PX1),
  and a page 1920 by 1080 then films at 1920 by 1080. The script logs the canvas's own size.
- Film at Quality Full: Light draws no plants. `scripts/trailer/landing-film.mjs` says the quality of every picture.

## Not done

- The film plays on watching time. On the campaign's clock it waits for a landing to be a committed flight.
- The camera record (FC7). Sound of the entry follows the film's own heating and speed as before.

## How it was checked

`landing-film.test.ts`, `ground-weather.test.ts`, `hud.test.ts`; in the browser `landing-table.e2e.mjs` (the film cuts,
stops, moves; a player's picture follows a pressed view). Every shot looked at in Wireframe, Chart, the green screen and True on
software GL: project files `sse4/handover-screens/TV11-screens/`. True on a real graphics card is owed.
Fudge rows: FILM-shake, FILM-craft, FILM-window, WX1-deck.

## A walk goes by how long the key was down (29 Dec 2026)

PR 1474's online run went red at `run-through.e2e.mjs:167`: the table never saw the GM walk. `poseAt` stepped the walker once a drawn frame, the first frame as no time and the rest as at most 0.1 s, so a picture slower than the press (1.5 s there) moved nobody, and any slow picture walked slowly. The camera controller now counts how long each walk key was down (`walked()`), a press between two frames among it, and the walk goes by that: at most a second at once, in steps of a tenth so no wall is stepped over. Shown by holding each frame back 1.7 s: the old build does not move, the new one walks 1.4 m; at ordinary speed 2.1 m in the 1.5 s press, which is 1.4 m/s. How slow the online machine really was is not measured.

Also: a walker put down past the walk's edge (1,900 m) was pulled 127 m back by the first step. Noted, not mended: just after that landing (Mars, off a landmark) the standing place flips between 1,824 and 2,026 m west a few times before it settles.

## Fourth look: a dotted band and bright dots under lightning (30 Dec 2026)

- The band on the ship's screen was the planet's own far ground (`wide-lines`, 1,000 to 3,600 km off), bending away past the horizon and showing through the hills on the RTX 4070. Not once in software drawing, at any size, so the mend is by reasoning and is not proved until the next look on the card. The ground's depth buffer is logarithmic and each shader writes its own depth, so `polygonOffset` and the pull in `vertexNode` do nothing; the depth was also read off the face at its edges, the fault `faceDepth()` already mended for True. Now every ground look reads it on the face, lines carry their pull in it (`pulledDepth`, corner.ts), and lines whose look passes more than 12 km under the world's round are not drawn.
- The bright dots under lightning, by the horizon: the flash's mesh had the same depth. It reads it on the face too. Same caveat.

## The film's cuts (Alex, 30 Dec 2026)

"enter clouds from outside camera - leave clouds from ground camera", "intercuts to inside and greenscreen", "window view with plasma outside". Then, of the sound: "The onboard sound can be the one continuous piece that holds it all together. Only switching away right at the end when it disappears into the clouds to change the view from the ground and hear those engines fire up from below." So under low cloud `LANDING_FILM` is: outside, window, outside at the hottest, window, chase, ship's screen, outside into the cloud, window in it, ship's screen flying blind in it, then the ground from the mist to the touchdown with no cut. Seen from the ground only when the cloud's base is under 3 km (`low_cloud`), else from above and behind as before: a craft coming out of high cloud is a dot from the ground.

## It slows all the way down

The kernel's samples can stand ten seconds apart, and the page joined them by straight lines, so a craft fell at one steady 35 m/s all through its burn and stopped dead on the pad. The last 3 km are now joined by a curve that keeps the speed each sample states (`slowedAsStated`).

It falls on as it was falling until its engines light, and is slowed only from there (`withLighting`). When they light after the kernel's last sample, nothing said they burned and no flame was drawn. The burn is then worked out from the weight, the slowing left to do and the air's drag, against what the engine can give (`LandingEngine`). The kernel sampling its own burn more finely would do this better; that is a kernel change, not made.

## The same place grows the same wood (30 Dec 2026)

Three runs down to one spot drew 2,807, 2,932 and 2,807 trees, so two takes of one landing need not match. What stood depended on how the eye came there, in three ways: a chunk of trees kept the ground it was first read from, finer or coarser than another run's; the reach of the trees came in when there were too many and went out again only with plenty to spare; and the low plants were not laid again when finer ground came in under them.

Now a chunk is read from the finest level that holds all of it, the reach is worked out from the trees themselves, and once the eye rests everything is laid for exactly that eye. `plants-same-place.test.ts` comes to one spot four ways, with cards to spare and with too few; it fails on the old code. The film script waits for the ground to be laid before each picture (`data-ground-laying`).

Not covered: a tree's sun and its near or far shape while the eye is moving still follow the last few steps, as before.

## A late line moved the ground tools (30 Dec 2026)

PR 1484 went red at `groundworks.e2e.mjs:211`: the dam tool was picked, the ground pressed, and the page said another tool's words. The tools stand over what the landing did to the ground, at the foot of the picture, six pixels under the press. One line more there lifts them, and the press takes the tool then under it. That fits what the page said; the extra line itself was not caught here in four runs. What the landing did now waits until the tools are put away, which also leaves more of the ground in sight.

## Far cloud by day, from above (30 Dec 2026)

A look by day on the PC showed a hard white line along the horizon. Since "thin cloud seen level sends back what its slant does" far cloud is as bright as its long way through makes it, which is right, but it was drawn as if no air stood between it and the eye. `gpu-weather.ts` `deckOn` now puts the air before the deck when the eye is over it (`airTo`, the view tables the ground already uses), and the meter's twin (`ground-weather.ts` `deckMeter`) does the same. `weather-light.e2e.mjs` measures it: far cloud 0.995 before, 0.402 after, where the air's own light is 0.4.

The same pictures showed a step across the sky, high over the horizon, from an eye far up: the dome held the sky at its level row down to 0.6 degrees under level and then jumped to the true one. It is held only at the last row that passes over the ground for the eye's height (`ground-air.ts` `skyRow`).

Seen in software drawing on Samsa VI by day at 62 and 30 km. Not yet seen on the PC's card, nor over thin cloud from low down, where the PC saw the widest band.

## Broken lines on the green screen (30 Dec 2026)

On the held green screen at 4K the ground's lines broke into dots in a valley's floor: the coarser level's flat faces ran on under the finer level's rim at the same height and stood over its lines. They now fall under the rim as True's do (PR 1482's `RIM_FALLS`), by their own wider cell. Seen broken before and whole after in software drawing at one moment of the landing; the PC's card has still to be looked at.

The film script now also waits for the detailed ground after each launch: the flight begins some ten seconds before it is read, and a single look taken straight away showed a landing with no jungle.

## Yellow sparks along the glowing air (30 Dec 2026)

The first moving cut from the PC (RTX 4070, 1,780 pictures) showed what stills had not: yellow dots along the edge of the glowing air, one picture long, in about 40 pictures. The shell's fade was read at the pixel's middle, which at an edge seen side on can lie far off the face, and `exp` out there grows without end. It is read on the face now (`streaming.ts`, `onFace`), for the engines' flames too. `weather-light.e2e.mjs` turns the shell before an eye with four looks a pixel: without the mend its brightest pixel is not even a number, with it 2.2 times the shell's own light. To be seen in motion on the card before the final takes.

## Three seconds less grey before the engines (30 Dec 2026)

In the first moving cut the ground camera watched her come out of the mist well, and then fall for four seconds more with nothing changing before the engines lit. The ground shot is now two shots from one camera, joined with no cut to see: "mist" to 450 m in 3.5 s (it took about 5), and "down" from there in 10.5 s (about 12). With every shot in, the film is 57 seconds rather than 60, and the film script says so (`--flight-s 57`); the app still plays any landing in 60 unless told otherwise. Worked out from the first cut's figures, not yet filmed.

## The ground's camera has a hand on it, and a late hard burn (Alex, 30 Dec 2026)

Of the first moving cut: "the screen looks frozen as teh ship appears from the cloud as the zoom and tracking is too perfect. cinemantic needs to have slightly differing views. perhaps show it emerging frm clouds as it appears and a zpppm back to see the edge of teh trees to watch it come in. needs a quick last blast to retro to slow final apprach to look natural. just an effect rather than full physics", then "a bit of camera wobble from a distance". He was right about why: the lens opened as fast as she neared and never left her middle, so her size on screen changed by less than 3% in eight seconds.

- `ground-hand.ts`: a long lens finds her a moment late and keeps its width, so she grows; at 26 of her own sizes up it is pulled back once, a little too far and then settled, with the picture's foot near the level so that the trees' edge shows; then it follows a little behind. The wobble is a share of the picture, most with the long lens. All of it goes by the film's second, so a stepped take repeats. Reduced motion has no wobble and no kick.
- `late-blast.ts`: fudge row FILM-blast. Only the ground's camera sees it. The film's report gives `seen_burn` and `seen_height_m` beside the kernel's own, for the sound.
- `ground-hand.test.ts` fails on the old camera (one size for seconds on end, the ground's edge never in sight).
- The film's clock ran fastest where she was slowest: 2.6 times life in the last metre (`playbackKeys` counts motion in the eye, and there is hardly any). The last 30 m keep a pace of their own.
- A craft on a raised pad landed on the ground under it, 60 cm into the pad. It lands on the pad's top. A pad is also set again when the ground under its rim changes and not only under its middle, and the ground's camera is held over a pad's edge.
- Seen in software pictures at full quality: pulled back, she is small over the trees' edge; at touchdown she stands on the pad. The motion itself is for the PC.
- On WebGPU the ground's shaders asked for 17 textures a pixel, one over the limit, so it would have gone undrawn: cloud seen from above reads the air's four view tables at every pixel. The four are one texture now, 14 a pixel. Found by `tests/ui/texture-room/check.mjs` and a run on a real card; run that check after any change to what the ground or its weather reads.
- The ground shot on the RTX 4070 (30 Dec, 1f3186f3b, 14 to 18 s at 1080p) is clean of errors and does what Alex asked, but it cut away at the touch. The ground's camera now stays on her four seconds (`RESTS_S`) while the engines wind down, and her last two metres slow to the touch (they went at one steady 2.2 m/s). `data-film-now` says `down_s` in those seconds; the film script counts its tail from there.
- A pad's paint and burn marks stood 13 cm high as plates; they are skins a few millimetres apart now (`Piece.thick_m`). The Dunlin's plain grey box was its hold's locker drawn as bare frame; it is plated and painted with the hull.
- Figures that run on the ship's screen keep their decimals (38.0 between 38.1 and 37.9), so their text stays put.
- A pad's soot was four cut star shapes laid on it; Alex saw them stand on the pad (30 Dec). `builtModel` leaves them out now (`Piece.soot_m`) and the pad's own material is darkened where the drives come down (`sootOn`, `ground-built.ts`), so it lies on plates, seams and paint alike. The Shipyard still draws the shapes.
- The ship's screen said ENTRY down to the last burn, as the kernel's phase does. It says DESCENT once the air no longer heats her (`legOf`).
- The page plays its film in `flight_s` (60 s unless its link says otherwise), and the shots' own seconds are shares of that; the film script reckoned with 57, so `--from-u` with `--storm-at` put the lightning 2 s out and the report's `film_s` ran early. It reckons with 60 now.
- The Dunlin's belly tiles end in the same plane as its blunt nose, and the two flickered in the first glow shot. Tiles lap the hull's ends by 2 cm (`TILE_LIP`, `ship-build.ts`).

## Her instruments in the fire, and hot bells (Alex, 30 Dec 2026)

Of the final film: "An inside view of the intrumenets dueing that sequence to show teh hull temp would be nice too", and "maybe have teh enginesglowinbg red hot at the end?"

- A shot "gauges" (the ship's screen, 4 s) stands between the window's view of the fire and the hottest moment, which is still seen from outside. The shots round it gave up its seconds, so nothing from the later screen shot on has moved.
- The ship's screen shows the hull's skin while it is over 600 K: at the nose, half way and at the stern, against the limit its tiles are stated to take. It is the kernel's heating glowed away (`skinAt`) and the belly's own fall from nose to stern (`bellyShare`), the two the hull's glow is drawn from.
- Bells glow while they burn and cool by their own light once the flame is out (`bellNow`, fudge row F-TV13-bells): about 1,250 K at the touch, 1,000 K a quarter of a minute later. `data-film-now` says `bell_k` and `shot`.
- The film's storm can be started anywhere: a stretch with three bolts within 5 km on the way down (`--storm-at 20800.5`) lets their thunder arrive before the film ends.
- `film.json` says `alert` on each picture the ship's screen is in red alert, for the sound.
- The hull panel's small labels ran into each other at 4K; they leave out the unit, which the large figure has.
- What is counted from a touchdown (the bells' cooling) is counted by the picture's time. By the page's, a storm started hours on made the bells cold at once. The campaign's running clock is read the same way, so a film can step it.
- A craft told a heading in orbit keeps its roof side while its engines burn (`standing`, `crafts.ts`): it snapped upside down when they lit, seen while trying out a burn out of orbit for the film's opening.

## What the 4K take of the whole landing showed (30 Dec 2026, RTX 4070)

- The glowing air's streaks jumped from picture to picture in the hottest shot instead of streaming. They ran by the flight's second, and that shot flies nearly nine seconds in one: the pattern moved a whole repeat a picture. They run by the picture's second now, as rain does, the engines' flames too.
- A strike 17 km off stood as a sharp little hook in the window while she was inside thick cloud. A strike's channel now comes through cloud and rain as a lamp does (`straight`, `gpu-weather.ts`), and only its light fills the cloud. `weather-light.e2e.mjs` asks both: lost in thick cloud, dimmed and not lost through 5 km of rain.

## Words for a burn out of orbit (30 Dec 2026)

A craft that leaves its orbit with one burn against its motion, and falls to the air on the arc that leaves it, can be logged today as two pieces (`orbit`, then a `coast` round the same world, meeting at the burn). The burn is timed and pointed rightly; only the words were wrong: "falling past Earth for a slingshot". An arc still held by the world now reads "falling from orbit towards Earth". `flying_burn_tests.rs` flies one.

## The distance on the ship's screen (1 Jan 2027)

Past 1,000 km the screen said "SITE 1.00,520 km": the step that keeps a running figure's places stopped at the thousands' comma.
It is `keptPlaces` in `landing-display.ts` now, counts the comma in, and has its own test.

## Steady speeds (1 January 2027)

Alex, on the whole film with sound: "i am never hearing sounds as the film never really runs at 1x - it changes speed far too often - it is confusing and disorientating, SLOW it down a bit"; then "not real stretches at true speed - we want an interesting journey - just not changing speed 3 times a second"; "this will be the cinematic cut. the non cinematic will just follow the ship down inside or outside"; "the players/gm can always scrub the clock to fast forward".

- It changed speed 26 times: every shot had its share of a minute, and the ground's apparent motion set the speed inside it (`playbackKeys`, gone).
- Now the shots fall into four legs (`FilmLeg`), and a leg runs at one round speed from `speedStep`, the nearest to what its shots ask for together. The Dunlin on Samsa VI: fire ×4, 33 s; fall ×60, 8 s, silent; cloud ×8, 23 s; from the mist to the pad true speed, 19 s. 82 s in all.
- Past ×10 (`FORWARD_PAST`) a leg is a fast forward and is silent; slower than that she is still heard.
- The ground's camera comes on nearer the cloud's base, so true speed doesn't hold on grey.
- "Cinematic" is the cut. "Follow" is one camera held all the way down: choosing it goes to true speed (a stopped flight stays stopped), and Moment and Play speed move on from there.
- `flight_s` is now about how long the cut is meant to be (80); the film script reads the real length from the page.
