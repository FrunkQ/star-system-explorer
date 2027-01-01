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

- Fuel for the book's times comes from the relativistic rocket: 41,487 t and 997,910 t (798,328 t before the second pass made the Blip-A heavier).
- The book's figures came from published summaries, not the book. Astrophage's grain mass is from memory. Both are marked authored in the pack.
- Not here, by plan: the meeting, the dip and the dated flights.

## Second pass, 25 Dec 2026: the film's ships, and the Liberator

Alex asked for the Hail Mary and the Blip-A as the film has them, the centre of the Hail Mary sliding out on its cables, the two ships turning together when docked with the tether out, and the Liberator in a Blake's 7 pack. All are built from Shipyard parts. What the Shipyard lacked was added as settings and general parts, never as a drawing for one ship.

**Settings any part now has.** Narrow either end (`scale.taper`; mass, room and skin follow it). Move the stern or nose end toward the ship (`lean_m`, `lean_nose_m`) and stand it off the hull (`out_m`), each following the hull it is clipped to. Slide along the hull (`along`). Carry a strut's tip forward or aft (`tip_m`). Clip on up to six copies. One point is offered on each part's hull instead of a grid of them, and the part is slid from there.

**Parts.** Hull sections (plain, fluted, eight-sided, six-sided), a round tank, a swing joint, a strut plate, a petal shroud, a six-spar frame, a rack of rods and a lattice plate. The shell's area figure (27.4 kg/m2) is from the Apollo 13 press kit's interstage and has not been checked against a second source.

**The ships.** Hail Mary: 47 m, four states (together, slid out on its cables, swung across them, turning). Blip-A: rods about 300 m long, the film's look; the book says 139 m. Docked pair: a design of its own, turning at 2.95 rpm. Liberator: `store-packs/blakes-7`, 780 m, read off a side view Alex supplied; weight, fuel and thrust are ours.

**The tether is the general one.** The Hail Mary's cables are the let-out mount (`Mount` state `let-out`) that any design can use. The line let out into air (LN1) builds on this same mount, with reel speed, hang, drag and pull added to it, and the sampler as a part on its end. There is to be no second tether.

**Faults found and put right.**

- A ship told to change state drew one frame and stopped on a slow GPU: the stage asked whether anything was moving only before it drew (`tick`, `stage.ts`).
- A postcard taken after a state made the ship longer or set it turning stood as near as the state before, and cut the ship off. The builder now reports its camera again when the framed size changes. Seen by eye on the cards; no automatic test covers it.

**Known, and mended 27 Dec.** The docked turn had the pair swinging round a point in the Blip-A's hub. The film has them side by side: see "How the two turn" below.

## Third pass, 27 Dec 2026: whole systems, the beetle, and the story as postcards

Alex: no running lights on the Blip-A ("Rocky was blind"); "at least 3 developped solar systems Erid, Earth and Adrians homes"; "fill out the system realistically... we had some modelled in sse3 on the store - we can reuse if they make sense"; the journeys "as travelogue postcards at the right time", "All under REAL physics"; the beetles, "1 ship times 4". Pack 0.2.0. The story, card by card, with what waits for what, is in the pack's README; every figure of the book's and where it was read is in its `BOOK-FIGURES.md`.

- **From SSE3.** Our own Local Neighbourhood map's Tau Ceti agrees with the measurements (g, h, e, f and the belt), so that shape is used, with the figures from the paper. Its 40 Eridani does not fit the book (Erid at 0.61 au with a 121-hour day) and has another story's planet in it, so nothing of it is used. The Tau Ceti on the store is another person's work, and has two worlds close enough together to doubt, so nothing was taken from it.
- **What is invented has to be possible.** No invented world pulls its star by more than 0.8 m/s, and `orbit_stability` finds each system lasts, with one pair to watch in each, as Mercury is at home (`the_systems_enter_and_last`).
- **Adrian had 1 % nitrogen; it now has none.** Nitrogen kills Taumoeba, in the book.
- **Beetle.** 125 kg of fuel and 0.93 of light speed, with a stop, leave 4.7 kg for everything else.
- Lights: `running_lights: 0` on the Blip-A and on the docked pair, with lamps as parts for the Hail Mary. Since AT1 the mark for each part (`unlit`) replaces this.

**Found, and mended in the pass after.** The coordinator asked this track to own them.

- The camera bar's shutter left the day's weather off a world's card, so Adrian came out blue. There is now one way a view becomes a postcard, `postcardHere` (shell), used by the shutter and by a world's own "Take a postcard"; the globe says what weather it draws in `weatherOn`.
- A ship under ten metres has a blueprint of its own size, lettering and all (`blueprint-room.ts`). Ten metres and over is drawn as before.
- A pack's set of designs that all have a `height_km` goes into orbit: no spot on the ground is asked for, `east_m` is metres ahead along the orbit, and each keeps its own name (`orbitSet`). The pack has two: the ships met, and the Hail Mary with her four beetles.
- `scripts/build-postcard-set.mjs` followed screens that had changed. It runs again, and the base set's three cards are remade: their old pictures showed worlds as the app drew them in November.

**Found, and left.**

- Flights between stars take only generated stars, and a ship between stars has no place to be drawn ("Plan voyages between placed systems").
- Fixed on main since (FT2, PR 1397): a pack that brings a tech advance joins the built-in ladder by itself, so none has to name `sse.base-tech`. `every_store_pack.rs` holds that every pack in `store-packs` goes into a fresh campaign. The pack now brings a xenonite line, marked fiction, for joining two ships.

**From the film** (Alex, 27 Dec, 13:36): "in the film after they first meet... so hm can extend and spin and blip-a matches it", "and reconnects the tube". The Blip-A has a turning state at the Hail Mary's own rate, about a line that lies the same way.

## Ships on postcards, 27 Dec 2026

Alex, 13:23: "you can show ships in situ now". A postcard taken beside a craft (UR8, AT1) shows it in space, at home and wherever the card is sent. Not only for this pack: any craft, any card of the system view.

- **What a card carries** (`card-ships.ts`): for each craft beside the worlds that go, its name, its authored facts and the pieces of its flight log about the card's second (the one in force and its neighbours), word for word. So a state, a heading, what holds it, a line or a burn comes along unasked. Addresses alone are changed, for places on the card. Notes and words for the GM never go. At most 24 craft and 200 KB.
- **Its own second** (`at_s`, seconds from the present, beside `at_yr`): a date in years is half a minute out at a star's age, and a craft in orbit is 200 km on by then.
- **A design that is not here** is named, with the pack to add; the kept picture stays. If only some are missing the rest are drawn, and the card says which are not.
- **Found on the way, and mended for every card.** A still never asked where the bodies were at the card's date (`placedAt`), so its sunlight was the date in view's. A sent card carried authored facts and left the catalogued ones at home, so the Solar System's worlds came out at angle nought on their orbits. In a visit the ship stood in the dark. The test now compares the visit's picture with the sender's; the first one, which counted shades, passed with both faults in.
- **A set keeps its distances.** Each craft of a set was parked 3 km from the last, whatever the set said. Now the first finds a berth and the rest keep their places from it.
- **`unlit` parts have no lit windows** either: the Blip-A's hub had a row of them.
- **Names at one world** (`ship-names.ts`): craft close together stack their names in up to four lines, the chosen one first, and the rest are counted.
- A card with its own world travels as a file or as copied words, not as a link: the standing rule for such cards.

**What only the game master knows** (28 Dec, with the table secrets work). A card is opened by anyone, and a placed craft starts known only to the game master, so a card is held against `known_to` before it goes (`card-secrets.ts`).

- While players are connected a card goes as they know the place. Otherwise Send names what only the game master knows and leaves it out unless they untick the box.
- Left out means: the craft or world, its name, address, design and log; any fact or log piece on a known craft that names it; any fact kept back from players; and the kept picture, if anything players do not know of is in it or stands on the world it is of.
- A card that is of a hidden thing, or whose name speaks of it, is refused until the thing is shown. A lookup that fails counts as hidden.
- Save picture saves what is on the screen, so it says first what players do not know of and saves on the second press.
- Not covered: a hidden thing drawn in a picture the game master has already sent, or words they write on the back.

Checked: `card-secrets.test.ts`, `card-ships.test.ts`, `ship-names.test.ts`, and `ship-postcard.e2e.mjs` in True (on the PC's list).

**How the two turn** (Alex, 27 Dec, 16:23, with two clips: "is how the hail mary and blip a rotate - beside one another"). Side by side on one line, like two wheels on an axle: each turns about its own middle at the same rate, and the tube runs from the Hail Mary's crew section straight across, along the direction of the axle, to the Blip-A's rods. It is the better physics too: the middles both lie on the line they turn about, so neither ship pulls on the other and the tube carries no load. One design, `side-by-side`, holds both beats: `turning` with the tube let go, `joined` with it back. The docked pair keeps only its docked look, and the set "The two ships, let go" is gone: two ships strung out along an orbit do not share an axle. The clips are the film's, so nothing from them is kept in the repo.

## Joining and parting, 28 Dec 2026 (pack 0.2.2)

Two more cards, thirteen in all: "The Blip-A comes over" (beat 5), taken on the way in with the last of the gap closing, and "Each for home" (beat 11), taken some minutes after the springs have pushed them off. Both are the app's own Attach and Let go.

The closing scene was tried here on a course of its own; the cards came next, once the stars had their real places.

## Flown between the real stars, 28 Dec 2026 (pack 0.2.3)

Three more cards, sixteen in all, on the voyage planner's own legs ([VS3](VS3-real-stars-as-voyage-ends.md), [BS1](BS1-beside-between-the-stars.md)): nothing about where she is or how fast she goes is written by hand.

- **"Between the Sun and Tau Ceti"** (beat 2): half way, 99.5 per cent of light's speed. 13.1 years at home, 3.9 aboard.
- **"The beetles go home"** (beat 12, Alex's closing shot): homeward from Tau Ceti, her engines shut off after 554 days by home's clocks, at 0.92. The four are pushed off at 0.03 m/s and light their engines 640 s later. The planner takes each on to the Sun in 11.1 years, 687 days aboard. At 500 g they are out of sight in a second, so the card is the very second they light.
- **"For 40 Eridani"**: 554 days to stop, then the turn and the burn. 13.3 years by home's clocks and 5.2 aboard, the stop included.

Why 0.92: the later she turns back, the more fuel stopping costs. From there she still reaches 40 Eridani at a peak of 97.7 per cent.

Both closing cards are in infrared, because Astrophage shines there. By eye the engines are dark.

**A sent leg's words** named the systems at its ends ("from Tau Ceti to The Solar System"). They are left out now, as the addresses were (`card-ships.ts`).

**Two faults of 0.2.1, mended for every card.** Neither showed in a test, because each opened its card in the system the ships already stood in.

- A pack's ship card never drew live anywhere else: its ships were laid at addresses made from the card's id, and a pack's id has dots, which an address may not. The id is now made a slug first (`layShips`).
- A card whose system the viewer has too (the Solar System) looked for its ship in the viewer's own. A card that brings its ships is now always drawn from what it brings (`still.ts`): a campaign may have a Hail Mary of its own at the same address, in orbit. A card's facts are read at the card's own date (`card-ships.ts`), not at the campaign's now: four beetles let go in the story's future were kept as still held, and drew at their berths on her hull.

A craft let go of one that stays off the card no longer names that one.

Checked: `card-ships.test.ts`; `pack-systems.e2e.mjs` opens "Turning together" and "The beetles go home" in a campaign that has its own Hail Mary over Adrian, and counts four lit engines.

**Whose figures:** since VS4 the Shipyard's own figures say that these ships burn for days, and what push each is built for, so the card script sets one figure only: nothing is kept in reserve. The three flown cards came out the same when made again with them (28 Dec 2026).

## A story says how long has passed (0.2.4, 28 Dec 2026)

Alex: "and yeah... an x-years later...". The cards at Tau Ceti were dated 26 years before she left Earth, each system's cards being taken at the pack's own present. The script now moves the campaign's clock to each card's date first (`ON`), counted from where her own flight legs end, and all but the first three were taken again.

- **A set that tells a story** says so (`story: true`, any pack's), and the wall and the opened card then say how long after the one before each card is. It is read from the cards' dates (`laterThan`, `postcard-sets.ts`), never written by hand; less than an hour is not said.
- **The light**: the ships' cards at Tau Ceti stand round one point of Adrian's year, so the pictures are framed as they were. The number of days there is ours.
- **The beetle's card** moved to the start, where it is taken: over Earth, before she leaves.
- **Taken again on the new air** (28 Dec): every card, on the build that ages worlds' air and seas. Adrian is still green with dark red streaks, in a new pattern; Erid, both systems and the three flown cards look as they did, and her flights take as long. A card names the pack's version, so all sixteen now say 0.2.4.
- What a star's age means on the time bar is another thread's ("Label star age on the time bar").

## Both stars' measured figures (0.2.5, 29 Dec 2026)

A star's stated light now lights its worlds, and the pack's did not agree with the star's size and heat: 40 Eridani A was stated at 0.457 suns where 0.812 radii and 5,072 K give 0.393; Tau Ceti at 0.488 where they give 0.462. Both stars' radius, temperature and light now come from one measurement, Rains et al. 2020, table 4 (0.804, 5,126 K, 0.40; 0.796, 5,347 K, 0.47). Their masses keep their sources.

Ground temperatures in kelvin, run: before that change, with it on 0.2.4, and with it on 0.2.5.

| World | Before | 0.2.4 | 0.2.5 |
|---|---|---|---|
| Tau Ceti h | 1,029.9 | 1,044.1 | 1,034.3 |
| Tau Ceti g | 575.6 | 583.5 | 578.0 |
| Adrian | 421.7 | 427.7 | 423.6 |
| Tau Ceti f | 197.6 | 200.3 | 198.5 |
| Shepherd | 88.7 | 89.9 | 89.1 |
| Erid (the book's) | 483 | 483 | 483 |
| Planet Two | 300.9 | 312.2 | 302.2 |
| Threeworld | 267.5 | 278.3 | 268.7 |
| Planet Four | 102.1 | 106.0 | 102.5 |

Threeworld's temperature is worked out, not stated: no source we could read gives one.

All sixteen cards were taken again and laid beside the old: the framing is the same, Adrian is still green with dark red streaks in a new pattern, and the flights take as long. Adrian's close-up first ran out of time, because the picture was asked for before the globe had drawn the day's weather; `build-hail-mary-postcards.mjs` now waits for it.

## The Liberator mended, and four more from Blake's 7 (blakes-7 0.1.3, 31 Dec 2026)

Alex, 31 Dec: the Liberator "does not have green nozzles", the rear "is halved - not thirded", and the London, Space Command, the pursuit ship and the Scorpio go in the same pack.

- **Liberator**: plain caps on the pods; the ball ringed about its two sides, halved by one level band. Her length, weight and push are unchanged.
- **New parts** are forms written in `build-blakes-7-pack.py`. `piece()` is a one-size part; `plate()` in `command_parts()` lays a plate on a tube bent into a wheel. A form's `ring` is always ten sides round its tube, too coarse for a rim seen close, so the rim is 48 straight lengths. An `outline` must go round its own origin once, or its corners fly off.
- **Patches in one detail must not overlap**: they lie at one height and flicker into each other.
- **Sizes** and where they come from: the pack's README. Weights are the kernel's own sums; `blakes_7_pack.rs` holds `nav_ships` to them for every ship.
- Space Command turns once in 15 s for 1 g at the rim floor; "still" is its second state.
- **Lights**: only the Liberator says none. The other four leave the setting out: since it also lights the rooms (PR 1575), none would put Space Command's windows out.
- **Shipyard**: Example ships now lists a pack's stations beside its ships; keeping one keeps it a station.
- **The New Year picture is a postcard in the pack** (Alex, 31 Dec: "put it as a postcard in the b7 pack. that shot, at that time"). `postcard-press.e2e.mjs --pack blakes-7` presses it from a campaign that has only the pack.
- **Sizes** (Alex, 31 Dec: "have the size comparison"): the pack's page "How big are they?" and the postcard "All five, side by side". The ships' orbits are worked out from places set in metres round one point 500 km up, camera and Sun on the same side so that none shades another.
- **Trap, not mended**: a card whose camera is about a world and level with its horizon is refused ("its camera does not read"), because `checkPose` in `pose.ts` compares up with the way to the world's centre even when the camera has its own direction. Mending that check alone opens the card on a black picture, so something after it makes the same mistake. Make the card about a ship instead. A card that carries ships and is about a world goes wrong a second way: on arrival `aboutShip` in `arrive.ts` moves the camera's distance from the world onto the ship, so it stands thousands of kilometres off. The New Year card was made about the Earth and is kept about Space Command for that reason, the eye and the view unchanged.
