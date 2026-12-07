# Photoreal from galaxy to cave: the ladder, rung by rung (6 Dec 2026)

Thread "Check photoreal from galaxy to cave". Assessment and plan only, no code. Checked against main at
e1517770 (status files, designs), project memory, and the newest screens in project files. This is a gap map,
not a verdict on pictures (Alex, 2 Dec: picture judgements wait until more is in place).

How each rung was judged, so the weight is clear:

- **Seen, real GPU, this week**: round 3 photo matches of worlds and giants (5 Dec, RTX 4070, main f275b8b,
  `MATCH3-rocky.jpg`, `MATCH3-giants.jpg`).
- **Seen, headless only**: ground (GU1, GU2 screens), cave (GU10 screens), inside a giant (FH8), sky dome
  (Y5n3), cosmic web and galaxies nearby (FL5, GZ5, GZ6; these are from 26 to 29 Nov and may be stale).
- **Not seen by this check**: the whole galaxy in True, rings up close, a descent from orbit to ground. Stated
  from status files only.

Nothing was re-shot for this check. There is no single set of pictures that walks the ladder, which is itself
the first gap (package L1).

Words used: **close** (a stranger would take it for a photo at a glance), **halfway** (right shapes and colours,
plainly a render), **rough** (reads as a diagram or a blank), **missing** (no True picture exists).

## The ladder

| # | Rung | Drawn today | How real | What is missing | Who owns the fix |
|---|---|---|---|---|---|
| 1 | Cosmic web (330 million light years) | Galaxies as points lit by their own stars, old warm, young blue; dark matter under HUD | halfway: honest, but a faint dot field; the web does not read at a glance | voids hold 40% of the matter against 15% measured (logged fudge), so filaments are weak | "Build cosmic web view" track, no live thread; kernel change in the core lane |
| 2 | Galaxy group, galaxies nearby | Each galaxy a picture made by rule from its type, tilt, colour; ours and the three biggest neighbours their real faces; satellites, streams, the group's edge | halfway: small smudges at true size; fine as a map, not a photograph | motion vectors (GZ16, Alex's ask of today); a galaxy cannot be flown to from here; no glow between or behind galaxies | vectors: the new thread "Build the local star map with motion"; the rest unowned |
| 3 | Whole galaxy | Arms, bar, bulge, dust lane, collision marks as light layers in every band | not seen; by its design halfway: smooth layers, never breaks into stars | the join from galaxy light down to single stars; knots of young stars and glowing regions on the arms | unowned (galaxy charts track is idle) |
| 4 | Local stars | Nothing in True (only a flat list of the home cell's stars) | missing | the whole rung | **owned from today**: "Build the local star map with motion" |
| 5 | Sky behind everything | Generated stars as sharp points, the band, galaxies, glowing regions, remnants; press a star | close (Alex: "LOVE") | quiet dark clouds (Y5n4, core lane); the band too flat (known kernel gap); real stars wait on the ESA licence | sky backdrop track, builder resolved; Y5n4 unstarted |
| 6 | A system | Star with glare, churning surface, spots, flares, prominences; worlds; four sample members per belt in their own shapes; comets with coma and both tails | halfway to close for stars; belts read as sparse dots | jets and shed shells exist as drawing code but are not on screen (SG5b, blocked on the kernel); ships never drawn in True (TV11, TV12); belt members between the four samples | star look track idle; ships with the flight track; belts unowned |
| 7 | Rocky and icy world from orbit | Kernel ground with sharp craters at size, each world its own rock colour, caps, seas, clouds, haze, aurorae, honest night side | halfway. Round 3: Venus, Phobos match; Mars's cap is a third of the disc and its markings run in bands; Mercury tan with blob plains; Earth's cloud a fine speckle, no storm systems; Io smooth, no volcanic marks; Moon has no ray craters | PQ9 fresh rays, PQ17 lakes as rectangles, PQ5 Titan and Venus deck heights, PQ19 Mars markings (a third not met), Io's markings, cloud systems, Mercury's colour; dirty ice in review | picture quality plan names all of these, but **no builder is live on any** except dirty ice (review) |
| 8 | Giants | Decks coloured from the gas mix, oblate, stirred faces on by default, storms from the weather | halfway. Round 3: Saturn butterscotch with the right rings, Uranus and Neptune blue. Jupiter's bands far too faint, no Great Red Spot on the lit face; Neptune the same blue as Uranus, no dark spot | band contrast, great ovals visible at disc size, Neptune's depth of colour | giants' threads all resolved; **unowned now** |
| 9 | Rings and small bodies up close | One kernel ring per world with resonances, gaps, waves, phase and shadows both ways; potato shapes | rings close at system scale; up close not seen | ring particles near the camera (VP-R4); four small bodies with no surface (PQ8); comets only in the system view | small bodies track idle; **unowned now** |
| 10 | Coming down: 500 km to 2 km | The orbit picture sharpens to about 80 m; the ground view starts at a landing site | rough to missing as a continuous view: you cut from orbit to the site | no flight between; cloud decks at their own height with shadows (VP-A4 part 2); horizon haze from height; real Mars, Moon and others still drawn from generated plates with invented names | travel lower ports (GZ3) unstarted; real elevation asked of Alex 5 Dec, unanswered; **the seam itself is unowned and undesigned** |
| 11 | Ground at human height | Place-keyed ground from 80 m to 2 cm, landforms, rivers, dusty sky with a blue sunset on Mars (PR 999 in checks) | rough to halfway. The sky and dusk light are good. The ground is smooth swells in one flat colour: no rocks, no material grain, no crisp shadows on small relief | materials (GU4), rocks and bushes (GU5), landing marks (GU5b), cloud and ring shadows (GU6), measured ground (GU11) | designed and accepted (ground up close), **no builder started on any of these** |
| 12 | Cave mouth and inside | Real passages with trench, shaft and portal openings; you can stand on the floor (PR 1007 open) | rough: flat black walls and a flat floor, boxy edges; topology is right, the picture is not started | light inside (sky light through the opening, bounce, lamps), wall and floor material, rubble at collapses | topology: "Build caves as real passages". Light and material: unowned (Alex: features later, so only light and rock belong now) |
| 13 | Inside a giant | Deck tops and bases from the kernel, light by depth, flat coloured layers | rough: bands of flat colour, the last levels solid pink and red | cloud as volume, shafts, towers; the dive handover (GU12) | first cut done; FH9 next and GU12 unstarted, no builder |

## What this says in short

- The **top and the sky are in decent shape** for where the build is. The whole galaxy and the join to single
  stars are the soft spot up there, and the local star map (started today) fills the one missing rung.
- The **middle is the honest state Alex already knows**: worlds and giants are the right colours with real
  causes, not yet photographs, and the fixes are named in the picture plan. The problem is not design, it is
  that most of those packages have no builder at the moment.
- The **bottom has the biggest distance to the aim** ("close to SpaceEngine"): the ground engine is in, but
  what makes ground look real (rock, grain, small shadows) is the unstarted half, caves have shape and no
  light, and there is no continuous way down from orbit.
- Two rungs nobody owns or has designed: **the descent between orbit and ground**, and **light inside
  enclosed places**.

## Packages for the unowned gaps, in order

Ordered by Alex's rules: renderer first, systems before content, one general mechanism, heavy work in shaders
or named fudges, snappy. "L" is this list's code only.

| # | Package | What it gives | Size | Needs | Kind |
|---|---|---|---|---|---|
| L1 | **The ladder shoot.** One saved postcard per rung, cosmic web to cave floor, re-shot by one command on Alex's PC; the reference postcard tool taught the rungs that are not worlds (web, galaxies, sky, ground, cave) | one sheet that shows the whole ladder after any render change; this audit enters the repo with it | S | nothing | Opus builder, trailer scripts |
| L2 | **Ground materials and rocks** (GU4, GU5, GU5b as designed) | grain, rock scatter, bushes as plain lumps, blast scar and tracks; the single biggest step toward the ground aim | L | PR 999 merged | Opus builder, renderer |
| L3 | **One shadow and light lookup for enclosed and shaded places** (GU6 widened): cloud, ring and terrain shadow on the ground, plus sky light through an opening, one cheap bounce as a named fudge, lamps | caves and overhangs lit truthfully; small relief gets shadows; reused by giants' decks | M | PR 1007 merged | Opus builder, renderer |
| L4 | **Giants' faces**: why Jupiter's bands and great ovals fade at disc size, Neptune's colour against Uranus | Jupiter reads as Jupiter from across the system | M | nothing | Opus builder, weather and true-air |
| L5 | **Rocky faces, one batch from the picture plan**: PQ9 ray craters, PQ17 lakes that fill basins, Mars cap size and markings (PQ19 next step), Io's volcanic marks, Mercury's rock colour | the round 3 misses closed at their causes | L, core lane for PQ17 | nothing | Opus builder, kernel surface |
| L6 | **The way down** (short design first): one continuous view from orbit to standing, cloud decks at height with their shadows (VP-A4 part 2), haze by height, the orbit picture handing to the ground clipmap with no cut | rung 10 exists | design S, build L | L2 helps | Fable design, then Opus |
| L7 | **Real ground for real worlds** (end-to-end objective 3): NASA elevation tiles and IAU names | Mars is Mars | M to L | Alex's yes (asked 5 Dec) | Opus builder |
| L8 | **Weather that looks like weather from orbit**: Earth's cloud as systems not speckle, Titan and Venus deck heights (PQ5) | Earth passes for Earth | M | nothing | Opus builder, weather |
| L9 | **Rings and small bodies up close** (VP-R4, PQ8, comets on the Body screen) | rung 9 up close | M | nothing | Opus builder |
| L10 | **Galaxy to stars**: the whole-galaxy picture breaks into stars and glowing regions as you close in; star jets and shells on screen (SG5b's kernel read) | rung 3 joins rung 4 | M | local star map landed | Opus builder |
| L11 | **Inside a giant as volume** (FH9, GU12) | rung 13 | M | L3 | Opus builder |

**Recommended to start now, side by side:** L1, L2, L4, L5, and the L6 design. L3 starts when PR 1007 merges.
They touch different files (trailer scripts; ground renderer; weather and air; kernel surface), so they do not
queue behind one another except L5's PQ17 in the core lane.

## Questions for Alex

1. Start L1, L2, L4, L5 and the L6 design now, L3 after the caves PR? Recommend yes.
2. Real NASA elevation and IAU names for the Solar System's worlds (L7; asked on 5 Dec, still open)? Recommend
   yes.
3. Caves: you said features later. Light inside and rock on the walls count as the picture, not features, so
   L3 covers them now. Agree? Recommend yes.

---

# Addendum: every view at every level (6 Dec 2026, 15:03)

Alex: "we need every view (diagram/chart, 3d, wireframes (variants too) and real." "At every level". Levels are
the seven steps of the place line. Read from what each view declares in code on main (e1517770, each view's
`controls.ts`), not from walking the screens, so "yes" means "offered", not "checked working". The ladder shoot
(L1) should take every rung in every style, which is where broken ones will show.

Lens rules kept: only True has the Lens; Chart, 3D and Wireframe are illustrative and carry none (done, PR 850).

| Level | Chart | 3D | Wireframe | True | Gap owner |
|---|---|---|---|---|---|
| Cosmic web | yes | yes | no ("coming") | yes | Wireframe: nobody |
| Galaxies nearby | yes | yes | no | yes | Wireframe: nobody |
| Galaxy | yes | yes | no | yes | Wireframe: nobody |
| Local stars | flat campaign map only | no | no | no | all four owned: "Build the local star map with motion" |
| System | yes | yes | no | yes | Wireframe: nobody (ship flight wants it as the players' flight screen, TV11) |
| World | yes (the globe) | folded into Chart on purpose ("the globe is already 3D") | no | yes | Wireframe: nobody |
| World, Sizes | yes | yes | yes | yes | complete |
| Site, ground and caves | yes | yes | yes | yes | complete |
| Site, inside a giant | no | no | no | yes (first cut) | nobody |
| Between World and Site (descent) | none | none | none | none | "Design the descent from orbit to ground" (L6), to cover all four |

Side views that are not levels: the sky from a place is True only by its own stated reason (no star chart
diagram exists); a black hole is True only, its Wireframe bent grid (XO6) waits on the close-up.

Wireframe variants: accepted as WF1 and WF2 in the megastructures design (Lines, Vector, Flat, Flat lit, one
universal choice), never started, "needs a renderer owner". Today there is one Wireframe look, on Sizes and Land
only.

So the whole gap is five things: Wireframe on five levels, its variants, Local stars (owned), the descent
(owned by the L6 design), and the giant's interior.

## Packages

| # | Package | Gives | Size | Needs |
|---|---|---|---|---|
| V1 | **Wireframe looks, one module** (WF1 as designed): `wire-look.ts` with Lines, Vector, Flat, Flat lit; pressing Wireframe again cycles them; one device preference; Sizes, Land, the ship builder and station plans moved onto it; no lens | the variants, in one place | M | nothing; renderer owner |
| V2 | **Wireframe on every level** (WF2 widened): the same module drawn from the scene each view already hands to 3D, switched on for web, galaxies nearby, galaxy, system and world | Wireframe at all seven levels, every variant | M to L | V1 |
| V3 | **L1 widened**: the ladder shoot takes every level in every style, so the sheet is also the coverage check | broken or empty views found | S | L1 thread |
| V4 | **L6 design widened**: the descent in Chart (a profile of height against ground track), 3D, Wireframe and True | no new hole when the descent lands | none extra | L6 thread |
| V5 | **Inside a giant in all four** (with L11): Chart as the sounding diagram, 3D and Wireframe as deck surfaces | last Site gap | M | L11 |
| V6 | **A star chart of the sky** (Chart and Wireframe of "Sky from here") | only if Alex counts the sky as a level | S to M | his answer |

Recommended: start V1 now on one Opus renderer builder (the design is accepted and says it can start), V2 straight after in the same thread; fold V3 and V4
into the L1 and L6 threads by message; V5 with L11 later.

## Questions for Alex (added)

4. On the World screen, 3D is folded into Chart on purpose (the globe is already 3D). Keep that, or give World
   a separate 3D style (a plain shaded globe with no map colours)? Recommend keep.
5. Does the sky from a place count as a level needing a chart and Wireframe (V6)? Recommend no for now.

---

# Alex's answers (6 Dec 2026, 15:39 UTC: "Agree all your recs")

1. Start L1, L2, L4, L5 and the L6 design: started by the coordinator at 15:02 (threads "Shoot the photoreal
   ladder on the PC", "Build ground materials and rocks", "Draw Jupiter's bands and Neptune's blue", "Draw rays,
   caps and marks on rocky worlds", "Design the descent from orbit to ground").
2. Real NASA elevation and IAU names for Solar System worlds: **yes** (L7; thread "Use real ground for Solar
   System worlds", delivered as pack data, never compiled into the kernel).
3. Light and rock inside caves are picture work now, not "features later": **yes** (L3; thread "Build one
   lighting system for all").
4. World screen keeps 3D folded into Chart: **keep**.
5. The sky from a place is not a level needing its own chart and Wireframe: **not for now** (V6 dropped).

V1 then V2 run as "Build Wireframe looks for every level"; V3 is with the ladder shoot, V4 with the descent
design.

Also from Alex in the same messages, applying to every package above: "Save space too remember. Pack things up
for the kernel to load." and "let's see some save file sizes. Good ... early indicator we are storing or
processing too much".
