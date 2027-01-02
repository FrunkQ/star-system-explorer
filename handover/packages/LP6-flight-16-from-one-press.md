# LP6: Flight 16 from one press

Alex, 31 Dec 2026: "will we see a starship takeoff and landing film for Flight 16, recorded as a travelogue to replay?"
LP5 built the takeoff and both catches; this makes them postcards that play and follow on from each other.

## What was built

- **A postcard can launch a rocket.** A site says what stands on it (`site.launch`: which rocket, which pad, which way), and a
  card that `ends: "launch"` stands it there and watches it leave. "Watch the launch" is a way of arriving on any card taken
  while a rocket is leaving, and "Then watch the launch" follows a zoom. The link carries it too (`rocket`, `pad`, `heading`).
- **A postcard can go on to another** (`travel.next: { card }`). When its launch, landing or ride has ended, a small bar names
  the next and goes there after 7 s, or at once, or not at all (Stay here). Both answers are the screen command `postcard_next`. Going anywhere else ends it. A ride gone on to
  sets off without a press, once its camera is where the card says.
- **A craft from a pack is drawn beside its world when it is the one looked at.** The kernel only counted such craft at a
  world; `ships_at` takes `follow`, which tells that one by itself with its place about its world. The chart room draws it as
  the design its pack names. Every craft of the History of spaceflight and the other flight packs can be looked at so.
- **The Flight 16 set** in the History of spaceflight 0.8.8 (`scripts/spaceflight/flight-16-cards.mjs`): the launch with the
  booster's catch, once round the Earth beside the ship, the ship's catch. The orbits are the flight log's own; the climb and the
  ways down are flown by the kernel from the pack's Starship V3, and are ours, not SpaceX's.

## Traps

- A card's `view` for the ground needs `seen`, `scale` and `lens` as well as `style`, or it opens with nothing drawn.
- A pack's craft has no address: its id is its log's own name. The camera is asked for again while its log is read, but each
  asking starts the visit over, so it is given 8 s (`setOff` in App.svelte).
- `heading_deg` 106.5 comes from the orbit's 30.5 degrees (GCAT) and the pad's latitude, going south-east over the Gulf.

## Checked

`packages/ui-contract/test/launch-card.test.ts`, `packages/renderer/test/craft-followed.test.ts`,
`crates/sse-kernel/src/followed_flight_tests.rs`, and `tests/ui/flight-16.e2e.mjs`: one press plays all three. That one is about
True, so it runs on the PC (`tests/ui/pc-true.json`); here it was run with the software picture.

## Not done

- In orbit the ship hangs nose up, as any craft left alone does (`hangs`): how the real one pointed is not in the log. Its tiled
  side happens to face the Sun.
- The weather is our own for that day: rain at Starbase under low cloud, which hides the middle of the climb.
- The twenty-two hours between are one trip round.
- A True look and the 4K film on the PC (script below).

Seen on the graphics card (31 Dec) and mended here: a stage of many engines has its flame gathered into nine (nineteen now), picked round
its rings; engines of one ring differed in the last figure of how far out they are, so six of the nine stood on one side and
the flame came out as separate jets (`flameAt`, gate in `stage-home.test.ts`). The ship's film starts once its card is closed.
At ignition the flame's box began level with the deck and fought it in stripes: it begins just under it (`gpu-launch.ts`).
Not mended here: the ship's engines light only once it is upright. The descent brakes along its way from the moment they
light, so the turn has to be over by then (`descent.rs` `Flip`, `flipTurn`); the real ship lights them to turn. That is the
descent's own physics, handed to "Land and launch any ship anywhere".

Three faults of the app found by this pull request's checks and mended with it (1 Jan 2027), each with a check that was red
first: the galaxy chart's torn stars left the page while another ring was read (`GalaxyChart.svelte`); a card put down while
its route was read threw (`Card.svelte`, mended on main the same night); and the ship's screen's controls, known some 13 s
into a way down, pushed "Skip to the ground" along the film bar (`Surface.svelte`, a row of their own).

A fourth, in the autosave (`campaign-store.ts` `recordOf`, `tests/ui/keep-turns.test.ts`): it read the campaign's record
and then its state, so a change landing between the two left a save marked with the new state and holding the old record.
A reload before the next save came back without that change. Now both are asked for again until they are of one moment.

The film (2 Jan 2027): `scripts/trailer/postcard-film.mjs` presses each card of a pack's set and films what the app then
plays, with its cuts, speed mark and sound, and joins the cards. On the flight's own date Starbase has rain under full
cloud, so the film flies on 8 and 9 January 2027 (`--days-later 18`), both dry with a third of the sky covered; the cards
keep the real date. The orbit goes through Earth's night, so the film cuts from dusk to dawn (`--ride-cut 9-22`).
