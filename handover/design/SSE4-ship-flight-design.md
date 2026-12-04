# SSE4: ships flying between places, seen and remembered (track TV)

Status: **ACCEPTED, 29 Nov 2026.** Alex, 29 Nov: "Yes to all above and yes to those 2", which takes every recommendation in section 12 (all nineteen questions). Step 1 (TV1, TV3, TV5) is built; see `status/ship-flight.md`. Written at first as review and design only, at the coordinator's word for Alex's ask of 29 Nov 02:11 UTC: "Ships need to travel and need to remember where they've been. It would be great to see them visually travelling and be able to see track marks on the HUD ... the landing sequence and everything pulled together a bit like a movie ... We've got lots of pieces of this built, but we've not actually pulled everything together so you can actually fly from A to B to C and have perhaps autopilots running on other ships ... The only ones you need to keep up to the clock all the time are the ones in the visual scene. Does that make all sense? Do we need to do a bit more design work?" And his addition of 02:16 UTC: "All the drive types. Offering cheap slingshots and options to pass other places. I was never entirely happy with the transit system before. I felt it didn't give people enough choice and was too confusing ... risk, so some routes are more hazardous ... but they're faster or slower ... pick the max burn rate and choose how much fuel you use ... crash couches ... spin ships for gravity on long journeys ... one part of the ship attached to another part of the ship but away from it and spinning ... accurately simulate that within the whole compound vessels and centripetal forces." And at 02:17 UTC: fit-out (high-g couches, sensors, shields, weapons) is done on the ship designer itself, and a million-tonne ice hauler trying to land on an Earth-like world "is going to be ridiculous and impossible to take off ... a flimsy beast. But I guess we have all the physics in place to actually work that out." TV is a code only, never shown in the product.

Read against main at `4992ae7d` (PR 759). Every figure in this note that is not already cited on main is **unverified**: the Consensus paper search is out until 1 Dec 2026.

## 1. The short answer

1. **Your picture is right, and the kernel is already shaped for it.** A ship's flight log is a list of dated pieces (orbit, course, landed, mounted, between stars). Where the ship is at any date is one look-up and one solve, with nothing stepped. That is exactly "only revisit them on course changes". It is deterministic for free, because the answer never depends on who was watching or how the clock got there.
2. **The planning is strong.** Courses, windows, torch flights, slow spirals, jumps, relativistic flight, fuel and refuelling, aerocapture, entry and landing with dangers, power, the flight log, mounts, release and capture are all on main and tested.
3. **The flying is missing.** Five gaps stop A to B to C today:
   - A ship on a planned course has **no position**. The log answers "on a planned course" with no place, so a ship in flight cannot be drawn. Only orbits, landings and one kind of solved arc give a position.
   - **No main view draws a ship.** The system chart, system 3D and True show no ships and no tracks. Ships appear only on the Voyages card, Roll call's list and the Land screen.
   - **"Fly" is a cut, not a flight.** Pressing "Fly Beowulf there" writes the log and puts the party at the destination at once. The clock does not carry the ship.
   - **Autopilots cannot travel.** Programs (J6 part 1) run, but their "go" arrives at once; J6 part 2 (travel through the planner) is not built. The sequence that would fly burns, releases and landings in order (CM6) is not built either.
   - **Nothing wakes a ship when something is due.** The one op for "what happens between two dates" (`happenings`, TP6) is not built, so the clock cannot slow for a burn or tick an unseen ship at the right second.
4. **Do we need more design work? A little, and this note is most of it.** The physics, the data shapes, the clock rules and the stand-in rules are all designed and accepted elsewhere. What was missing is the join, which is sections 5 to 10 here. Two things still need their own short piece before they are built: a **mock-up of the flight film and the flight HUD** (section 9; you judge these by eye), and **ascent from the ground** (RS5, already agreed to be designed after CM5). Everything else can go to builders from this note.
5. **Choice of course is thin today.** The planner prefers Fastest, Save fuel or Balanced, with one g limit per ship. There are no slingshots, no "go by way of", no say over how much fuel to spend, no crew limits that depend on couches or species, and no spin gravity in the physics (a station's spin is only a look). Section 8A to 8C design these: a short list of named courses in plain words, three dials, hazards dated along the track, crew limits from who and what is aboard, and spin worked out for any spinning part or compound.
6. **First visible win is small.** Three packages (TV1, TV3, TV5) put every ship that has a log on the chart, moving on the clock, with its track behind it and its plan ahead. None of them needs the sequence, the programs or the marks.

## 2. Words

| Word | Means |
|---|---|
| Piece | One dated stretch of a flight log during which the ship does one thing (an orbit, a coast, a burn arc, on the ground) |
| Plan | The pieces ahead of now, marked `planned` |
| Track | The pieces behind now: where the ship has been |
| Course change | Anything that makes the plan wrong: a new order, a fuel edit, an edit that moves a world the plan meets, a missed capture, the GM writing over it |
| Sequence | CM6's ordered steps (burn until, release, capture, coast, transfer, land, launch) that the planner turns into pieces |
| Program | J6's state machine that decides what a ship does next (explorer, miner, patrol) |
| Autopilot | Program, planner and sequence together. Players and GMs give it an aim; it flies |
| Followed ship | The one ship a view is watching |

## 3. Review: what is on main

| Piece | Where | State |
|---|---|---|
| Courses in a system: Hohmann and Lambert with windows, torch with turnover, patched escape and capture, hazards, dose, light delay, difficulty | `sse-nav` `plan`, op `plan_route` | built, tested |
| Slow spirals for low thrust, thrust following the starlight | `sse-nav` spiral (RK5 parts 1, 2a) | built; beamed leg not |
| Voyages: one finder over bodies, belts and star systems; fuel carried, refuel stops, gambles with odds, refusals in words | `sse-nav` `voyage.rs`, op `plan_voyage` | built |
| Jumps and other FTL as pack rules (six fields), relativistic flight with both clocks | `ftl.rs`, `voyage.rs`, op `jump_map` | built |
| Ship at a world: aerocapture, entry, runway and powered landing, take-off from small airless worlds, dangers and rough chances, nothing refused | `entry.rs`, op `ship_at_world` | built |
| Descent flown second by second with telemetry (height, speed, g, heating, phase, thrust) | `descent.rs`, op `plan_descent` | built |
| Choice of course: prefer Fastest, Save fuel or Balanced; one `g_limit` and a fuel reserve per ship; hazards listed per course (some dated) | `sse-nav` `RouteRequest`, `hazards.rs` | built; thin (section 8A) |
| Brief g tolerance by duration, for entry | `entry.rs` `brief_g`, pack points | built; entry only |
| Slingshots | a `flyby` event exists in the log for recorded flights | not in the planner |
| Spin gravity | `station-design.ts` `spin` (a look) | not in the physics |
| Power ledger, heat, radiators | `power.rs`, op `ship_power` | built |
| Flight log: dated pieces and events on any construct, position from the log, split and join | `flightlog.rs`, ops `log_flight`, `flight_log` | built; no position on planned courses or between stars |
| Mounts: carry, release with a push, capture with reach and speed checked | CM1, CM2, CM4 | built |
| Real flown logs (Apollo 11, Cassini, Voyager 2 and about 1,270 more) | Sol today pack | built; a pack, optional |
| Drift and ways out when the tanks are dry | `drift.rs` | built |
| Programs: states, picks from what the crew has sensed, intents, replay | J6 part 1 | built; travel is instant |
| Voyages and Route screens, At-world card, fuel gauges and draw-down | `views/voyage`, `views/route` | built |
| Land: the descent flown as a camera with a telemetry line, the lander on the ground, players follow | `views/surface` | built; plays on the wall clock, not the campaign's |
| Entry glow: shield temperature and a bow shock from peak heating | `renderer/ship-abilities.ts` `passGlow` | built for a still pass; not driven through a descent |
| Ship pictures from parts, the builder | CM13, CM14a to c | built |
| Range rings as a HUD layer | RK12 part 2 | built; not mounted on the chart |
| One clock for all motion, still when stopped | CLK1, CLK2 | built |
| Whole-second dates, process declarations, pace ladder | TP1, TP2a, TP4 | built |
| Stand-in pictures while things move | FL0, FL1 (FL2 in review) | built |
| Travelled changes of place (the journey) | GZ design; crash zoom FL5 | partly built |

Not built, already designed: CM3 budgets across mounts, CM5 staging block, CM6 the sequence, CM8; J6 part 2; TP3 the clock object, TP6 `happenings`, TP7 pacing; RS5 ascent; RK3's travel share (flight formulas as named Equations); the view styles (Wireframe is on the control but answers "coming with the view styles"); V8's player console and course requests; the Motion layer (GZ).

Three smaller findings:

- **Two records of where the party is.** The screens keep `party.at` in the workspace; the kernel keeps the flight log. "Fly" writes both. They can disagree after a reload or an edit.
- **Arrival is assumed.** Every arrival is "parked 300 km up (assumed)". The capture burn is priced, but the orbit it leaves is not kept.
- **A solved arc is solved again on every read**, from the piece before it. That is slow for a long log and, worse, the past moves if someone edits the world it met.

## 4. What is missing, in one list

1. A position for every kind of piece.
2. Departure and arrival as real pieces (out of the parking orbit, into a stated one).
3. Reads for drawing: a ship's track, and every ship in a system at a date.
4. Ships and tracks on the chart, in each view style.
5. The clock carrying the ship; arrival as something that happens.
6. An itinerary: A to B to C with what happens at each stop.
7. Flight formulas as visible blocks (the autopilot's maths in plain sight).
8. The sequence (CM6) and programs that travel (J6 part 2).
9. Marks for flight events, and unseen ships ticked only when something is due (needs TP6).
10. The flight HUD: Δv, braking distance, time to burn, closing speed.
11. The flight film: departure to touchdown as shots on the clock, with the entry glow following the descent.
12. A verdict the ship builder's plain spec can ask for ("carry this from here to there and back").
13. Ascent from a world with air (RS5).
14. A real choice of course in plain words: named courses, slingshots, by way of a place, the user's say over thrust, fuel and risk.
15. Crew limits on acceleration from species and equipment.
16. Spin gravity, for a ship, a station and a spinning part of a compound.

## 5. The design in one idea

**The plan is the state.** A ship's whole future is written once, as pieces. Each piece can say where the ship is at any second of its span from its own stored numbers. Nothing about a ship is worked out again until its plan changes.

Everything Alex asked for falls out of that:

- **Remembering** is the log itself; it only grows.
- **Tracks** are the pieces drawn.
- **Dozens of ships** cost nothing while unseen, and one cheap solve a picture while seen.
- **Determinism** holds because position is a function of the log and the date alone.
- **Scrubbing time** backward and forward gives the same answer every time, so a look-ahead equals the committed run.

In the time design's words: a flight plan is a **line**; a descent or an ascent is a **march** inside its own window from its own anchor; a release, a capture and a jump are **jumps**. Nothing new is needed from the time design.

## 6. Position on every piece (TV1, TV2)

Each piece keeps the numbers that give position, written when the plan is made, never solved again:

| Piece | Keeps | Position at a second |
|---|---|---|
| Orbit | elements round a body (as now) | Kepler, as now |
| Coast (Hohmann, Lambert) | the arc's own elements round the star, solved once at writing | Kepler |
| Torch burn | start and end states, thrust over mass at start, turnover second | closed form: straight line under steady thrust, flip, brake, with the mass falling by the rocket equation |
| Slow spiral | checkpoints from the spiral leg-maker (it already marches once to price the leg) | interpolate between checkpoints, which are a fixed lattice of the piece's own time |
| Escape and capture | a hyperbola round the world, joined to the star-centred arc at the world's sphere of influence | Kepler round the world |
| Between stars, flown | start and end places, proper acceleration, turnover, coast speed | the relativistic closed form `voyage.rs` already uses for time and fuel; both clocks read from it |
| Between stars, jumped | the pack rule's answer: in transit with no place, or a straight line, as the rule says | by the rule; marked fictional |
| Descent, ascent | the kept telemetry of the flown march | interpolate |
| Landed, mounted | as now | the world's, or the carrier's |

Rules:

- **The past never moves.** A flown piece carries its own elements, so editing a world later does not drag old tracks about. A **planned** piece that names a world records which facts it read; when an edit reaches those facts (the ER door already knows), the piece is flagged stale and the plan is made again. That is a course change, and it is the only time a plan is recalculated.
- **Ends meet.** Each piece's end state is the next piece's start, checked absolutely in metres and metres per second when the plan is written. A plan that does not join is refused with the gap said.
- **Arrival is real.** The capture burn already priced leaves an orbit; that orbit is kept (its height from the planner's parking rule in `base-nav`, editable), in place of "300 km (assumed)".
- **One record of where the party is.** The flight log is the truth; the screens' `party.at` becomes a read of it.

Honest limits, each a fudge register row: two-body conics patched at the ends (no n-body for ships; the fresh n-body Alex ruled on is later); coasting burns are instant kicks at the piece ends, as the log already says ("big burns and flybys only"); a torch flies a straight line with the star's pull checked, not followed; no steering losses.

## 7. Many ships, lazily (TV3, TV8, TV9)

**The rule: nothing a ship does may depend on whether it was on screen.**

- **Seen ships** (in the scene a view is drawing): the view asks `ships_at {system, at}` once a picture and gets every ship there with position, velocity, piece kind and honesty mark. Each is one closed-form solve. This is a read; it writes nothing.
- **Unseen ships**: nothing is computed. Each ship's plan publishes its **marks** (depart, burn, turnover, arrive, entry, landing, release, capture, stop work done, stuck) through `happenings`. The kernel keeps the next due mark per ship in an ordered list. When the clock passes a mark, that ship's program is ticked once ("when its current action finishes", as J6 part 2 already plans), in order of date then address. A tick may write a new plan. Then it sleeps again.
- **Chance** (a solar storm, a part failing) is a keyed draw made when the piece is written, with the dose and the odds already on the course. It is never rolled per picture or per step.
- **Jumping the clock a year** passes every due mark in order, exactly as playing through it would. The check: one fixture fleet run three ways (every ship watched; none watched; the clock jumped in one go) must give the same record head, and the check is seen to fail first with a deliberate on-screen dependence put in.
- **Ships in systems nobody has opened** keep star-level places until a piece needs a world's position; then the system resolves the night sky way, from its seed, the same for everyone.
- **Ships meeting ships.** In 4.0 two ships meet only where a plan says so: at a place both are parked, or by a planned rendezvous (CM2's capture already offers one). A patrol sensing a passing ship is decided at its ticks from what its crew has been shown, as J6 senses now. Two plans crossing by chance in deep space are not looked for (question 4).
- **Cost.** Dozens of ships in view are dozens of Kepler solves a picture, which is nothing. A bench row holds 200 ships in one system inside the picture budget on the phone tier; past the device's limit the far ships draw as their last sample moved along a straight line between reads, which is a registered stand-in under the flourish rules (presentation only, the followed ship always true).

## 8. Autopilots on blocks (TV7, CM5, CM6, J6 part 2)

Three layers, each in plain sight:

| Layer | What it is | Where it shows |
|---|---|---|
| **Flight blocks** | Small cited Equations in the flow: rocket equation, staging sum (CM5), Hohmann pair, Lambert arc, steady-thrust flight time and turnover, capture and escape burns, plane change, braking distance (v² over twice the thrust over mass), suicide-burn height, entry heating at the nose, aerocapture corridor, parking height | The flow editor; "Why?" on every HUD figure opens the block that made it |
| **The sequence** (CM6) | Steps as data that the planner turns into pieces | The plan strip under the ship; editable by the GM, writable by Orac from a sentence |
| **The program** (J6) | Which aim comes next; explorer, courier, miner, trader, patrol and pirate as data in a ship-roles pack | The ship's card: its state, its next step, "stuck" or "needs your decision" with the exact reason |

Most flight formulas are in `sse-nav` as Rust today. Moving them into named Equations is RK3's unstarted travel share; TV7 is that work, listed in the fudge register's "candidates to move into flows" until done. The planner's searches (the window grid, the voyage finder) stay as Big Blocks with a reason, each with a view (the Window screen and the Route console already are those views).

Players never hand-pilot. A player seat asks the ship's computer for an aim and reads the plan (V8 part 5); the GM's approval rules apply as for any intent.

## 8A. Choosing a course (TV15, TV16, TV19)

Alex on V3's transit: "it didn't give people enough choice and was too confusing". V3 had two modes (Fast, Economy), a maximum g, an accelerate share and a brake share of the fuel, aerobraking, an assist, and hazards found along the path. The parts were right; the sliders were the confusion. SSE4 keeps the physics and changes the offer.

**It is the ship's flight computer** (Alex, 29 Nov 02:54: "Maybe we portray this as a flight computer. Charting courses and offering options to the user GM or a player window with 'flight controls' enabled"). The course offer, the three dials, the plan strip and the Flight HUD are presented as one thing the ship has: its flight computer. It charts, it offers, it says why, and it flies what is chosen. It pairs with the ship broker the builder uses for "Build it for me".

- **Who sees it.** The GM always. A player seat only when the GM grants that seat **flight controls** for that ship, a per-seat, per-ship permission on the Run desk (off by default, remembered with the campaign). A seat without it sees the Flight HUD and the chosen plan, read only.
- **What a player with flight controls can do.** Turn the dials, read every offered course, and pick one. The pick is an intent like any other, so the GM's approval rules apply: it flies at once, or waits for the GM's yes, as the GM has set.
- **It is not hand-piloting.** Nobody steers, throttles or times a burn. A person states what matters and chooses among courses the computer has already charted; the computer flies. The standing rule holds.
- **What it knows is what the crew knows.** A player's flight computer plans from that crew's knowledge (surveyed fuel, known hazards, sensed ships), as programs already sense; the GM's sees the truth, with the difference marked.
- **A ship with no working computer** (damage, a primitive craft, a pack's rule) offers only what its era could: fewer families, coarser figures. That is pack data on the ship, not a special case.

**First, where to and what to do there** (Alex, 29 Nov 03:01: "the user needs to pick a destination and (optionally) what to do there: dock, hold, fly past (to drop off missiles, no brake burn)"). The flight computer asks two things before it charts anything: the destination, and the aim on arrival. The aim is optional; left alone it is Hold. It changes the plan, the fuel and the risk, so every course in the list is priced for it.

| On arrival | What the computer plans | What it costs or risks |
|---|---|---|
| Hold | Brake into an orbit at a stated height, or keep station beside a named construct | the capture burn (or a pass through the air) |
| Dock | Hold, then a rendezvous and capture at a named port (CM2's capture check). The approach aims at the port's own position along its facing, read from the construct's port facts (`port.<id>.at_m` and `.facing`, `sse_trigger::mount::port_frame`); reach and attitude are worked out by the docking, since nothing checks them yet | a little more fuel and time; a miss costs another turn |
| Land | Hold or go straight in, then entry and landing at a site | shield, legs, landing fuel; `ship_at_world`'s dangers |
| Fly past | No brake burn. The closest distance and the passing speed are stated, and anything may be released at closest approach | far less fuel; the ship cannot stop there, and the list says where it goes next and when it could next stop |

These are one mechanism, not four: an arrival is a wanted state relative to the target (matched and touching for Dock; matched at a distance or in orbit for Hold; on the ground for Land; unmatched for Fly past). V3 had the seed of this as a single "intercept speed" where zero meant dock. Each stop of an itinerary (section 10) carries its own aim.

A release on a fly past is CM2's release from a course: the dropped construct (a probe, a lander, a cargo pod, a missile) starts its own log from the carrier's state at that second plus the push, and flies its own plan from there. A missile is a construct with a drive like any other; what it does on arrival is a game pack's business, and this design stops at the range rings.

**Every course is drawn, not only listed** (Alex, same message: "The course used to show diagrammatic views. That should be adopted here"). V3 drew the path on the map and a graph of the stress along the journey with its burns. Here each row of the list carries a small picture with two parts:

- **The path**: the course from above, with the worlds' orbits, where each world is at departure and at arrival, any world passed, and the arrival drawn by its aim (a ring for Hold, a square for Dock, a foot for Land, a line straight through for Fly past).
- **The strip**: the course along time, left to right. A wait is hatched, burns are solid blocks as wide as they last and as tall as their push, coasts are a line, hazards are marks where they fall, and the fuel left runs along the bottom.

**The picture is given room** (Alex, 1 Dec 18:35: "put the path and burns a bit more space. Mobile, stack on top of each other. It's important info and very small"). It is the part of a row a crew reads first, so it is never a thumbnail: on a wide screen the path and the strip sit side by side at a size where the burns and their days can be read without leaning in, and on a phone each course becomes a card with the path above the strip, both the full width of the card, and the figures under them.

Pointing at a row lays that course over the main view in pencil beside the one being flown, so two courses can be compared in place. The pictures are chart grammar marks drawn from the course's own pieces (section 6), so they need no second code path and follow the view style.

**A short list of named courses, every time, in the same columns.** Time, fuel (as a share of the tank), hardest push (g and for how long), risk (a level and its worst reason), and when it leaves. One line of why under each. The families:

| Course | In plain words | Who can fly it |
|---|---|---|
| Cheapest | "Wait 7 months for the window, then coast" | any drive that can kick |
| Cheapest leaving now | "Go today; costs more" | any |
| Delay launch | "Leave in 43 days: arrive 2 months sooner on half the fuel" | any; shown only when waiting beats leaving now |
| Slingshot past a world | "Swing by Venus for a free push: slower, cheaper, and you pass Venus" | any; the search finds which worlds help |
| By way of a place | The user names a place to pass or stop at; the planner prices it | any |
| Steady push | A long gentle burn out, a coast, a long burn in | sustained drives |
| Hard burn | "Burn to the halfway point, turn, burn to stop" | torch drives |
| As hard as the crew can take | The hard burn at the crew's limit for that long (8B) | torch drives |
| Slow spiral | Months of tiny thrust | electric drives, sails |
| Brake in the air | Any of the above with the arrival burn swapped for a pass through the air | ships with a shield, worlds with air |
| Jump or other FTL | The pack's rule, marked fictional | rated ships |

**Every course carries its real name and a simple explanation, so the list teaches** (Alex, 1 Dec 17:27: "do we do all types of burn manoeuvre, may be a good way to give players more options... But mostly we are talking SF, so just direct burns once engines/fuels permit"; 17:28: "we should educate by naming (and explaining) them"; 17:29: "simple, like above"). The plain-words line stays first. Beside it sits the manoeuvre's real name, and opening the row shows four short facts in the shape of Alex's own table and nothing longer: how it burns, travel time, best used for, and why this ship is or is not offered it. No lecture; the block behind "Why?" holds the sums for anyone who wants them.

| Real name | How it burns | Travel time | Best used for | Row above | State |
|---|---|---|---|---|---|
| Hohmann transfer | two short burns | moderate | two near-circular orbits in the same plane, when the outer is less than about 12 times the inner | Cheapest; Delay launch | built |
| Bi-elliptic transfer | three short burns, swinging out past the target first | long | very large jumps (outer orbit about 12 times the inner or more) and big changes of tilt | new row, "The long way round" | **proposed**, not built |
| One-tangent burn (a faster solved arc) | two short burns, the first harder | short | getting there sooner when fuel allows | Cheapest leaving now; any faster arc | built, as general solved arcs |
| Gravity assist (slingshot) | a pass close by a world on the way | longer | saving fuel when a world is well placed | Slingshot past a world | TV16 |
| Low-thrust spiral | thrust all the way, very gentle | very long | electric drives and sails | Slow spiral | built |
| Brachistochrone (torch, or direct burn) | burn to halfway, turn, burn to stop | shortest | science fiction drives with the engine and fuel for it | Hard burn; As hard as the crew can take | built |
| Steady push (burn, coast, burn) | a long burn, a coast, a long burn | between the two above | drives that can push for hours but not all the way | Steady push | TV15 |
| Aerobraking, aerocapture | a pass through the air in place of the arrival burn | as the course it replaces | ships with a shield arriving at a world with air | Brake in the air | TV15 |
| Low-energy transfer | very small burns, letting two bodies' pulls do the work | very long | uncrewed probes carrying the most payload | none | **later**: needs many-body gravity for ships, which 4.0 does not have |

Three things follow. The names are real ones, never invented, and a pack's fictional drive (Jump) is named by its pack and marked fictional. A course the ship cannot fly still shows its name and says what it would need ("needs an electric drive or a sail"), which is where much of the teaching happens. And as Alex says, most play is science fiction: once the engine and fuel allow a direct burn the computer recommends it, and the slower named courses stay on the list as the cheaper choices.

**Bi-elliptic is proposed as a new course family** (the coordinator's reading; Alex has named it in his table but has not said an explicit yes). It is a three-burn sum on blocks already held (two Hohmann-like halves through a far point), as one cited flight block, and it is offered only where it actually beats the Hohmann course for this trip, in the same way as Delay launch: it never appears as a worse choice to be learned from by mistake. The crossover ratios are textbook figures and are cited in the block.

**Delay launch is offered only when it is better** (Alex, 29 Nov 02:54: "One option is always 'delay launch' for a faster or more efficient move as things align. Doable as an option if it IS better?"). The window search already runs over departure dates. For each course family it compares the best later departure with leaving now, and adds a Delay launch row only when the later one arrives sooner, or uses less fuel, or carries less risk, by more than a small margin kept in `base-nav` (editable). The row says what the wait buys in the user's own terms, counted from now: "Leave in 43 days: arrive 2 months sooner on half the fuel", or "Leave in 5 months: same arrival, a third of the fuel". When waiting buys nothing the row is absent, and "Why no delay?" on the list says so in one line. The search looks ahead one full cycle of the two worlds' alignment, so the next window is always found. "Cheapest" in the table above is the limiting case of this row, the best wait for fuel alone; the two merge into one row when they are the same departure. A ship already in flight gets the same row as "coast on and burn later" when holding a burn is better.

**"Most efficient that is enough" is the recommendation.** The user says what matters (be there by a date; keep a share of the fuel; no worse than this risk) and the planner recommends the cheapest course that meets it, saying which wish decided it.

**Three dials, not a panel of sliders:**

- **Push**: the most g to use. It is a slider that runs only as far as this ship can go, with marks along it that say what each level means (Alex, 29 Nov 03:02: the g limits offered are "in line with the ship capability", and a slider "with information ticks is easier for that"). The marks come from the ship and its crew, never from a fixed list: comfortable for the whole burn; home gravity; the crew's limit for this burn's length in the seats fitted; the limit in liquid couches if the ship has them; the structure's limit; the engine's most at full tanks and at near-empty tanks. The slider ends at the engine's most. Where the engine can push past the structure's limit, that last stretch of the slider is red (Alex, 29 Nov 03:03: "That last zone will be red!"): it can still be chosen, and the computer says what gives way first and what that costs, in the same way as going past the crew's limit. A ship's structure limit can differ by state (radiators and booms out or folded); the slider shows the one for the state the burn is flown in. A limit the engine cannot reach (a crew limit of 4 g on a ship that can push 0.9 g) is said beside the slider, not put on it, because only a pass through the air can push that hard, and that is judged against the crew and structure limits directly. Past the crew's limit stays allowed where the ship can reach it, with what it does to them (8B).
- **Fuel to spend**: the share of the tank this trip may use. Less fuel means a longer coast in the middle. Burning the whole budget with no coast is the "burn to halfway" case, and braking takes less fuel than speeding up because the ship is lighter by then. That is one block (burn, coast, burn under the rocket equation), not a special course.
- **Risk accepted**: Safe, Some, Any.

Turning a dial reorders the list. It never empties it: a course over a limit stays, marked with what it breaks ("needs 4 g for 2 hours: over this crew's limit"). Steer, never stop.

**Hazards live on the track.** Each hazard has a date on the course (the kernel dates some today): time in a radiation belt, a close pass of the star, storm odds from the star's activity, a belt crossing, dose, heating, months weightless, a gamble on fuel. They show as marks on the plan, in the Flight HUD as "next hazard", and as the course's risk level. A game pack maps a hazard to its own task or roll, as X3h does for landings. Nothing is rolled by the planner; it states chances and consequences.

**Every drive type from one description.** A drive is its thrust, exhaust speed, power source, fuel, throttle range, restarts, and whether it needs starlight or a beam. From those the planner knows which families it can fly: chemical and nuclear thermal kick; electric and sails spiral; fusion and antimatter torches push all the way; pulse drives push in steps; beamed drives depend on their sender (RK5 part 2b); FTL is a pack rule. A family a ship cannot fly is shown as refused with the reason. Drive kinds come from the palette (CM13) under their physics names.

**Slingshots (TV16).** A new leg-maker: a patched-conic flyby, where the turn comes from the approach speed and how close the pass is, limited by the world's surface, its air and its radiation belts (each a hazard on the pass). A burn at closest approach is offered where it pays. The search is over which world and which window, one flyby at first (question 14). The pass is a hyperbola piece round the world, the same piece shape as a capture (section 6), so it draws and plays like any other. Passing a world is also an opening for play: a survey, a drop, a message at short delay.

## 8D. One flight, end to end: ship, place, plan, fly (PROPOSED, questions 24 to 28; TV20, TV21)

Alex, 1 Dec 19:17: "That is 2 screens [in] one. Select construct. Select a destination (if FTL choose a star and follow FTL rules: fly to jump point, etc)... Select a reachable one (local system first), also have a sub-destination: L-point lobes, orbits (high, geo if available, and low). Any stations and ships in orbit. And land on any landmark. Indicate if destinations are not available (e.g. can't land). Also have the ability to dip into gas giants (stress loading allowable)... e.g. to escape detection. I guess a 'point in space' is also possible. I see this as a diagrammatic map (or real/wireframe) with dynamic zoom to show landing points. Means sites on planet can also be targeted. Can you think of a better way? Then once destination selected it offers flight plans (lower half) before flying them at the appointed time (top half). The flight can always be offline if we are elsewhere."

**The flow is four steps on one screen, read as one sentence.** "Wayfarer, to Mars, low orbit, by Delay launch, leaving in 43 days." Each part of the sentence is a step and can be pressed to change it; later parts are charted again when an earlier one changes.

| Step | Top half (the picture) | Lower half (the flight computer) |
|---|---|---|
| 1. Ship | the selected construct where it is now | its card: where it is, fuel, who is aboard, light delay to home (section 9.1) |
| 2. Place | the map, in pick mode: worlds first, then closing in on the world chosen to show its places | the same places as a list, each with whether this ship can reach it |
| 3. Plan | the chosen course drawn over the map in pencil, others on pointing | the course list of section 8A for that place and aim |
| 4. Fly | the flight itself: chart, track, or the film of section 9.3 | the Flight figures, Play and its speed, Cancel and its risk |

Nothing waits on the screen being open. Fly commits the plan; it leaves at its own date and the clock carries it whether anyone is watching or not (section 5, and the autopilots of section 8). Coming back to the ship at any later date opens step 4 at that second, or step 2 again if it has arrived.

**Is there a better way than a map? The map, with a list beside it that is the same thing.** Alex's map is right for pointing: it is where a person sees that the base is on the far side, or that a ship is already in that orbit. It is weak for finding one thing among many and for anything too small to press, and it cannot easily say why a place is out of reach. So the picker is both at once: the map above and the list of places below, always showing the same set. Pressing a place on either selects it on both; typing a name filters both. Three rules keep it simple:

- **It is the chart the app already has, in pick mode**, never a new map, and it is one component used wherever a place is chosen (Alex, 1 Dec 22:38, on question 24: "if we can use the same UI component then yes"): the flight computer's destination, a stop on an itinerary, and the GM's Move the ship of section 10 ("GM will get 'teleport' option too, a move a construct anywhere"), where every place is offered whatever the ship could reach and the result is a "moved by the GM" piece in the log. Any view style works (Chart, Wireframe, True), and the closing-in is the free camera's one-press framing: press a world and the view frames it with its moons, orbits and stations; press again on the world and it frames the globe with its sites. Pressing empty space steps back out.
- **Local system first.** The list opens on this system's worlds, nearest in travel time first. Other stars are one step further out, on the local galaxy map.
- **A place is a wanted state, as an aim already is** (section 8A). Every kind below is a target plus the state to end in relative to it, so the course maker needs no new idea, only new targets.

**The places inside a world.**

| Place | What it means | Offered when |
|---|---|---|
| Low orbit | a circle just above the air or the highest ground, at a height the computer states and the user can change | always |
| Synchronous orbit | the orbit that turns with the ground, over a stated longitude | only where one exists: outside the air and the Roche limit and inside the region where the world holds an orbit. Tidally locked and slow worlds have none, and the list says so |
| High orbit | a far, cheap-to-leave orbit near the edge of the world's hold | always |
| A chosen orbit | height, tilt and shape set by hand, or copied from anything already in orbit | always |
| L-points | L1 to L5 of the world and what it circles. L1 to L3 are held with small burns and the upkeep is stated; L4 and L5 are the wide lobes a ship can sit anywhere in | where the pair has them; L4 and L5 only where they hold (mass ratio), else marked "does not hold" |
| A station or a ship | keep station beside it, or dock at a named port | any construct there that this seat knows of (section 8A: what the crew knows) |
| A landmark or site | land at a named place: a base, a pad, a crater, a cave mouth | any named site on the globe |
| Any point on the ground | press the globe: land there | any solid or liquid surface |
| Into the air of a giant | dive to a chosen depth, stay a stated time, climb out. Depth is picked on a side view of the air with the cloud decks marked. The view from inside is the "From here" design's (`SSE4-from-here-design.md`, accepted 25 Nov, track FH: the column continued down, light down it, the decks seen from inside), which is designed and not yet built; the dive's course, limits and figures do not wait for it, its picture does | any world with deep air |
| A point in space | a point held beside a named body (so many km ahead of the station, above the pole), or a free point reached at a date, after which the ship is simply on the orbit that passes through it | always; holding a point that is not an orbit costs fuel all the time, and the rate is stated |

**Out of reach is shown, with the reason and the way out.** Each place carries the verdict of `can_fly` (TV14) for this ship from where it is now: reachable; reachable at a cost ("lands, cannot lift off again: thrust 0.7 of weight"); or out of reach with the first thing that fails ("cannot land: no shield and too little fuel to brake"; "no synchronous orbit: Venus turns too slowly"). Out-of-reach places stay in the list and on the map, dimmed, since knowing why matters and "implausible is not a limit": a GM may still send the ship, and the computer flies it honestly to whatever end the physics gives. A player seat cannot pick one.

**The giant dive is a real course, not a special view.** It is a fly-past whose closest point is inside the air: entry heating on the way in, drag and pressure at depth, and the climb out against both. The computer states the deepest the hull stands (pressure against the hull's strength, heat against the shield, push against the structure limit, all from section 10A), the fuel the climb takes, and how long the ship can stay. Hiding is the reason players want it: this design supplies the facts a sensing rule needs (depth, cloud and gas above the ship in each band of light, through the light blocks); whether a hunter then sees the ship is the sensing rule's answer, and no "hidden" flag is set here.

**Another star.** The place list steps out to the local galaxy map and a star is picked, then a place in that system as above. The journey is an itinerary (section 10) that the computer chains itself: fly to where the pack's rule lets the drive start (a jump point, a distance from the star, a gate), the between-stars piece by that rule (section 6), then the flight in from where it ends. The jump rules exist in the kernel (`ftl.rs`, op `jump_map`); what is not built is this chaining, and a system nobody has opened gives star-level places until it is resolved (section 7). It is its own package, after the in-system flow works.

**One op feeds it.** `places_for {ship, body, date}` returns the places of a body with each one's kind, target, default aim and `can_fly` verdict, filtered by what the asking seat knows. The map and the list both draw from it, so they cannot disagree, and a pack can add a kind of place as data.

## 8B. What the crew can take (TV17)

Today a ship has one `g_limit`, and entry has a brief-g curve. The general form:

- **A tolerance curve** of g against duration, from seconds to months, per species, as cited pack data (a published human table as the fallback; figures unverified until 1 Dec). A species from a heavier world starts higher.
- **Equipment moves the curve**: plain seats, reclined couches, pressure suits, liquid-filled couches where the body floats in fluid (Alex's example: about 10 g), drugs, cold sleep. Each is a part with a count, so it only helps the people it holds; the manifest says who is aboard.
- **The ship's limit is derived**, not typed: the least of its structure's limit and what everyone aboard can take for that burn's length with the equipment fitted. An uncrewed ship has only the structure's limit.
- **Past the limit is allowed and priced**: the course says the chance and kind of harm, per person, and the GM decides. Nothing is refused.
- The same curve serves entry and landing, replacing the entry-only one.

## 8C. Spin gravity, for ships, stations and compounds (TV18)

One block: felt gravity at radius r is the spin rate squared times r, with the rim speed, the difference from head to foot, and the sideways push on a moving person. Comfort ranges for spin rate are cited pack data (unverified until 1 Dec), editable.

It applies to anything given a spin about an axis: a ring on a ship, a whole station, a whole ship tumbling end over end, or two parts of a compound held apart by a boom or tether and swung round their shared centre of mass. The last is a mount in the `outside` place with a spin; no named ship is needed to describe it.

What the kernel works out, all from conservation:

- **Gravity at each floor** from its own distance to the centre of mass, so two unequal ends feel different gravities.
- **Pull in the boom or tether** (mass times spin rate squared times radius). This sizes the member, and so its mass: the builder's truss rule ("the lightest member that carries the stress") reads this block.
- **Spin-up and spin-down** cost propellant or need a counter-turning part; the angular momentum is a kept budget that only a stated torque changes (CM4's check gains this term).
- **Under thrust** the felt gravity is thrust and spin added as arrows, so floors tilt; the plan says so, or despins first when thrust is not along the spin axis.
- **Turning a spinning ship** takes time; the planner adds it to turnover. The wobble itself is not modelled (a registered fudge).
- **Letting go from a spinning arm** gives the released construct the arm's rim speed, through CM2's release push. A spinning carrier is a sling.

On a voyage, months weightless is a hazard on the track (8A); spin removes it, and so does thrust for as long as it lasts. The flight computer acts on this without being asked (Alex, 1 Dec 13:54: "do we have extended periods of 0 g or microgravity as hazardous to health? so always accelerate or spin the ship"): a ship with a section that can spin spins it on every coast by default, and stops it for burns, docking and landing as the structure needs; each course row says how long the crew are weightless and at what g they spend the rest; a ship that can neither spin nor thrust all the way is told so with the ways out (a spin section, a tether, a shorter course, cold sleep), never refused. How much g for how long is enough is a crew table figure (8B), unverified until checked. In the builder a section's Selected panel gains Spin, with the reading "0.38 g at the floor, 2 turns a minute". On screen the part turns on the campaign clock like everything else; when the clock runs faster than the pictures the note says so.

## 9. Seeing it

### 9.1 Tracks and the flight HUD (TV5, TV6)

Two HUD layers, on every view style:

- **Tracks.** Behind the ship, the flown track in ink; ahead, the plan in pencil (the chart grammar's pencil and ink already carry that meaning). One rule in every view style and every shot (Alex, 1 Dec 13:52, on the mock-up showing dotted and dashed lines only sometimes): flown is a solid line, the plan ahead is a dashed line, and both are there whenever Tracks is on. Each is drawn as one unbroken line so the dashes keep their length, with a dark edge so it reads over bright ground. In a camera view (Wireframe, True) the line is drawn only as far from the ship as it still runs straight from where the camera is, and fades out there: seen from beside it, a great curve runs to its vanishing point and then seems to turn a sharp corner along the horizon, which is true perspective but reads as a fault (Alex, 1 Dec 13:51). The reach is about the square root of twice the camera's distance from the ship times the curve's radius. The small diagram in the corner keeps the whole path. The line's points sit close together beside the ship and further apart with distance, and the ship's place between two log points is read on the curve their two speeds imply, never on the straight chord. Small ticks at even steps of time, so speed reads from their spacing. A mark at each burn, turnover, flyby and stop, named on hover. The whole log is kept; the chart draws the current voyage and the one before by default, with "all" a press away on the ship's card.
- **Flight**, for the followed ship: Δv left and Δv the plan still needs; time to the next burn and its length; speed relative to the target and range to it; **braking distance** at full thrust against range to go, which is the one figure that says "we are committed"; g now and peak; ship clock beside home clock when they differ. Every figure comes from the kernel through the figures door, with "Why?".
- **One switch, "Enable HUD", and a tick box for each element** (Alex, 1 Dec 13:57: "we need to have HUD controls, able to be toggled off, so we can get a video out the window with no info clutter"; 17:54: "have the trajectory diamonds as an optional HUD element... we need to combine them all: Tracks, Flight, Inset map and now trajectory (and horizon), likely others, as check boxes... 'Enable HUD', and those elements selected show. Just a UI simplification"). The HUD is one list of elements, each a tick box: Tracks, Flight (the figures), Inset map, Trajectory (the gates of section 9.3), Horizon, "Why?", and any element added later joins the same list and nothing else. Beside the list is one switch, Enable HUD. On, the ticked elements show and no others. Off, nothing shows, captions and labels included: the picture alone, which is what "Picture only" was, so that separate button goes. The ticks are kept while the switch is off and per screen, so turning the HUD back on brings the same set. The inset map is a HUD element like the rest, not part of the picture. A shot in the flight film carries its own set of ticks, so a film can hold a clean shot between two with figures.
- **Light delay** is not a flight computer figure. It is a fact of whatever construct is selected (ship, station, probe), shown wherever a construct's selection is shown, with the Flight layer on or off, because it is critical information (Alex, 1 Dec 13:51: "The light delay is not a flight computer thing... it is a general piece of information we need at the construct selection level... default to its nominal home, e.g. start port (if any)"; first asked 29 Nov 11:30). It reads "Light delay to" the construct's home: its start port if it has one, else the campaign's home world. The target can be changed to any world, station, ship or other object in the campaign, and the choice is kept per construct. The GM picks from everything. A player picks from, and is shown, only what the players know: charted worlds, their own ships, and tracks they have sensed (question 14). If the GM's chosen target is one the players do not know, the players' line falls back to home and never names it. The figure is the straight range at this second over the speed of light, from the same position read as the chart, so it costs nothing new; "Why?" gives the range.

Ships on the chart are marks from the chart grammar (it already has a construct mark), one click to follow. Players see their own ship always and other ships only as their crew has sensed them.

### 9.2 Each view style

| Style | A ship in flight |
|---|---|
| **Chart 2D** | Diagram from above: mark, name, track and plan, ticks, burn marks. Sizes are symbols. The planning view |
| **Chart 3D** | The same diagram with tilt: tracks rise out of the plane, drop lines to it, the transfer's shape is clear |
| **Wireframe** | The screen-in-a-film look: the ship as a wire model built from its own parts, worlds as wire globes, the track as a bright line, figures beside it. Cheap enough for any phone, and the base for in-universe looks (green CRT). The default for the players' flight screen |
| **True** | Real space travel. At true scale a ship is far smaller than a pixel, so from outside it is a point of light as bright as it really is: sunlight off its hull, and its drive plume when burning (a new cited block for plume light from jet power and temperature). Close up or from the chase camera it is its real model with real lighting and shadows. No lines unless the HUD is on. Nothing streaks or whooshes; near light speed the stars bunch and shift colour, which the exotic objects track already works out |

Alex, 1 Dec 13:58, on the mock-up: "view style 2d/3d, same? just call it Chart? Maybe do the same on the rest of the app." For a ship in flight the two rows above are one style held two ways, so the flight screens treat them as one, **Chart**, with flat or tilted as how the chart is held (a drag or a small switch), not a second style. Renaming 2D and 3D to Chart across the whole app is a top-level interface change and is the coordinator's to place (`SSE4-top-level-ui-and-onboarding.md`); this note follows whatever the app settles on.

The view styles note was held "until it makes most sense". Travel is where Wireframe makes sense; question 6 asks to release its first step.

True never enlarges a ship to make it visible. When the ship is too small to see, the view offers "Ride along" (the chase camera) instead.

### 9.3 The flight film (TV11 to TV13; mock-up first)

A flight shown "a bit like a movie" is a **journey** in the grand zoom's sense, made of shots tied to the flight's marks:

1. Departure: the burn from the parking orbit, the world falling behind.
2. The coast, with the clock run fast and the track drawing; Catch slows it for anything due.
3. Turnover or the mid-course burn.
4. Arrival: the capture burn, or the aerocapture pass with the glow.
5. Orbit, the world turning below, the site coming round.
6. Entry: heating rising, the bow shock, the plasma sheath, the wake.
7. Descent: chutes or engines, the ground coming up.
8. Touchdown, dust, engines off, the lander standing where it stopped.

Rules:

- **All of it runs on the campaign clock.** The film never plays on wall time. The director sets the clock's rate per shot from the pace ladder, so a seven-month coast takes seconds and a seven-minute descent takes seven minutes, or less if the GM says so. Stopped is still. The Land screen's descent, which plays on the wall clock today, moves onto the clock.
- **Every number on screen is the kernel's**, read at the clock's second from the same telemetry the picture is drawn from: height, speed, g, heating, shield temperature, Δv left, braking distance, range to the site.
- **The glow is physics.** Shield temperature from the heating at that second (radiative balance, as `passGlow` does for the peak), the shock stand-off already cited, colour from the temperature and from the air's own gases through the light blocks. The shock layer's brightness stays a registered display choice until a cited block replaces it.
- **Shots are data**: a camera rule (chase, ride along, from outside, from inside the ship looking out, from the ground, from orbit, the wireframe screen), a view style, which HUD layers, and the mark that ends the shot. A default film ships; a GM can reorder shots; the Run desk sends it to the table as a Show step.
- **The inside view's flight HUD** (Alex, 1 Dec 17:40: "inside view on wireframe would look cool with a HUD showing diamonds flying through like 'this way'... artificial horizon too... flight HUD should probably show them"). The view from inside has two HUD elements of its own, each with its own tick in the HUD list of section 9.1 (Alex, 17:54: "have the trajectory diamonds as an optional HUD element"): Trajectory, a row of diamond gates set on the plan ahead at even steps of the clock, so they fly past as the ship follows its course and their spacing shows its speed; and Horizon, an artificial horizon: the level line of the world below, or of the orbit plane away from any world, with a short ladder above and below. Both are drawn from the plan's own pieces and the ship's attitude, so they are true, not decoration. They show in every style and look most at home in Wireframe. With Wireframe chosen the inset map is drawn in the wireframe look too, with worlds shaded by lines, not fills, since this screen will often be played through a filter (Alex, 17:41). **Every Wireframe look must work here** (Alex, 17:41 and 17:42: "the normal render will have multiple wireframe options... the multiple presses on the wireframe button"; "just a reminder in the design to have all wireframe options"): Wireframe has several looks, stepped through by pressing the Wireframe button again, and the flight screens (ship, worlds, track, gates, horizon, inset, figures) are drawn through whichever is chosen. The flight HUD adds no look of its own and is tested against each one.
- **From inside** is a camera choice on any shot (Alex, 1 Dec 13:56: "camera INSIDE? option"). The eye sits in the ship and looks the way it is going, or out of a side window on the way down; the ship itself is not drawn, entry heat shows as a glow round the view, and the HUD marks the way the ship is heading. It is the same thing as the free camera's "Enter" or "Look from" on a ship (`SSE4-free-camera-design.md`, proposed), so it is built once there and the film only names it. What is seen through a real window or from a real bridge waits on ships having interiors; until then it is a plain view out from the ship's place.
- **Stand-ins** follow the flourish design: while the clock runs too fast for the proper picture the cheap one shows, and it settles on stop. The followed ship's place is always true.
- **Play has a speed** (Alex, 1 Dec 17:46: "a speed on the Play would be useful, from pause to realtime to a slider to speed up to this kind of speed. The RT you can use to put players under pressure"). Beside Play sits one slider: stopped at the left, then real time, then on up to the film's own pace for that shot at the right, which is where it rests by default. It is the campaign clock's rate and nothing else (the clock object of the time-scales design), so no second clock exists and every view on the table moves with it. Real time is a marked stop on the slider, since a GM uses it to put players under pressure: a seven-minute descent that takes seven minutes. Catch still slows the clock for anything due, whatever the slider says, and never speeds it up. The gates of the inside view are spaced by the clock's rate, about one every two seconds of watching, so they never crowd the view (Alex, 17:48: "the diamonds are a bit too frequent").
- **Cancel sits under Play, with its risk** (Alex, 1 Dec 17:46 and 17:47: "a UI with controls will allow you to cancel any time, so as well as drift, stay in orbit, or don't take off"; "have the cancel (and risk) show under the Play/Replay"). Wherever the play control is shown to someone who may change the flight, Cancel flight is under it, always, with one line saying what cancelling at this second does and a risk word worked out from the path the ship would be left on (section 10's table). The line changes as the flight goes: before leaving it is safe, mid-descent it may not be.
- **Players watch.** The GM can stop the clock on any second and the picture holds.

This is the part to mock up before building. The physics under it needs no more design.

### 9.4 What the players' screen shows (PROPOSED, questions 20 to 23)

Alex, 1 Dec 17:42: "We need to work out how a player view will show this." Proposed, using what the app already has (one shared players' screen by default, optional seats, the screen composer, themes, player data views) and adding no new machinery:

- **A flight is a player view like any other.** A default "Flight" player view ships, built from the same stack of combinable pieces: the picture, the flight figures, next on the track, the selected construct's line with light delay. A GM edits it in the composer or lets Orac assemble one, as for any player view.
- **Its default look** is the screen-in-a-film: Wireframe, from inside, with the gates and the artificial horizon, figures beside it. The campaign's theme picks which Wireframe look and any filter over it.
- **The GM puts it up from the Run desk.** "Show flight" sends the followed ship's flight to the players' screen; the flight film plays there shot by shot; with Enable HUD off it is a clean view out of the window. The GM's own screen is unchanged and keeps the truth.
- **It shows only what the crew knows.** Their own ship and track always; other ships only as sensed; hazards only as known; figures from the crew's own knowledge of fuel and place; light delay targets only from what they know. GM-only changes (put back, move) never appear. "Why?" stays, because the screen should teach.
- **The clock is the GM's.** The players' screen follows the campaign clock and holds when it stops. Players cannot scrub or skip.
- **What players may change on their own screen**: camera (ride along, outside, inside), view style, and which HUD elements are ticked. These are how they look, not what is true.
- **Flight controls.** On the shared screen the course list appears when the GM opens it to the table ("ask the table"), and a pick is a request. On a seat granted flight controls it is always there. Changing a flight (delay, change course, cancel) follows the same rule.
- **Seats, later.** Extra seats can each hold a different arrangement of the same pieces (a pilot's view from inside, a navigator's chart with the course list, an engineer's figures), which is the crew-roles use seats were designed for. Not needed for the first build.

## 10. A to B to C (TV10), and the ship spec's verdict (TV14)

- **An itinerary** is a list of stops, each with what to do there (park, land, refuel, load, wait until a date, survey). The Voyages screen gains the list; the finder already chains legs with fuel carried.
- **Fly** commits the plan as `planned` pieces and returns to the chart. The clock carries the ship. Pieces become the track as the clock passes them. **Skip to arrival** is a clock jump that Catch may interrupt for anything due. Fuel is drawn at each burn's mark, not all at the press.
- **Changing your mind** mid-flight is a course change: the plan from now is made again from the ship's true state at that second (place, speed, fuel left). The flown track stays.
- **The changes a flight offers, by name** (Alex, 1 Dec 17:40: "it would be good to alter a flight, i.e. leaving/docking, delay leaving; cancel flight, leave you drifting in space; or (GM only) cancel and reset or just move the ship elsewhere instantly"). They sit with the flight computer, for the GM always and for a player whose seat has flight controls, where a player's press is a request under the GM's approval rules:

| Change | What happens | Who |
|---|---|---|
| Delay leaving | Before the leaving burn, or while docked or landed: the departure moves to a later date and the computer charts the list again from that date, since a later date can be cheaper or dearer | GM; player with flight controls |
| Change course | The list again, charted from where the ship is and what fuel it has now | GM; player with flight controls |
| Cancel flight | Offered at every second of a flight, under the play control, with what it does now and its risk. The plan ahead is dropped at this second and the ship keeps the path it is on and nothing else. It is a real state, not a pause; courses from where it is left are offered at once, and the flown track stays. What that means depends on the stage: see below | GM; player with flight controls |
| Cancel and put back | The flight is undone: the ship is back where it started, with the fuel it had, as if it had not left. The log keeps a line saying the GM did this, so nothing vanishes silently | GM only |
| Move the ship | The ship is put anywhere at once: in orbit, docked or landed at the place chosen, with its speed matched to it. The log gets a "moved by the GM" piece, so no track is ever drawn across the system for a move that was not flown | GM only |

**What Cancel means, by stage.** The computer works this out from the path the ship would be left on, never from a list of stage names; the table is what that comes to in the usual cases.

| When | What cancelling does | Risk shown |
|---|---|---|
| Landed or docked, before leaving | Do not take off, or do not undock. Nothing has been spent | Safe |
| In a parking orbit, either end | Stay in this orbit | Safe, unless the orbit decays or supplies run short |
| During a burn | The engine stops. The ship is on whatever path the part-burn made, which may be an orbit, an escape or a path that meets the ground; the computer says which | From safe to deadly, by that path |
| Coasting between worlds | No more burns: the ship drifts on round the star. The computer says where the path goes and when it next comes near anything | High: supplies against the time to the next place a course can reach |
| Before a capture burn or pass | No capture: the ship flies past and carries on round the star | High, as for the coast |
| After the deorbit burn, or in entry | It cannot climb out: the ship is coming down. Cancel here drops the aim point, not the fall, and the computer says so | High to deadly |
| Powered descent | Engines stop only if the GM confirms, since the ship then falls. The safe change here is Change course (abort to orbit) if the fuel allows, and the computer offers it beside Cancel | Deadly without an abort |
| Touched down | Nothing left to cancel; the next leg is not started | Safe |

The risk word reads the same hazards as the course list's risk dial (supplies, fuel left, ground met, heating), so a cancelled flight and a chosen course are judged alike.

The two GM-only changes are the GM writing over the plan (section 2's course change, last case); they are edits to the campaign, not physics, and are marked as such wherever the log is read.
- **Leaving again** from the ground: the powered take-off that exists for small airless worlds; ascent through air waits for RS5.
- **The verdict.** One op, `can_fly {ship, itinerary, cargo}`, runs the same planner on the ship's own numbers and answers yes or no with margins and the first thing that fails, in words ("reaches Mars orbit with 4% Δv left; cannot land: no shield"). The ship builder's "What can it do?" and its plain spec ("carry what from here to there and back") ask this op and nothing else, so the builder and the flight never disagree.

## 10A. What a journey reads from a ship

Fit-out happens in the ship builder (Alex, 02:17: "they're best done on the ship designer itself"). The builder thread owns that side. A journey reads only the list below, through one read of the ship's record, so the builder knows exactly what to supply. Anything missing is said by name ("no structure limit given: assumed from the weakest part"), never guessed silently.

| A journey reads | Used for | On main today |
|---|---|---|
| Mass now: dry, each tank's contents, cargo, people | every burn, staging, the verdict | yes (`Ship`, kept tank levels); per tank across mounts waits on CM3 |
| Each engine: thrust, exhaust speed, fuel, throttle range, restarts, power drawn, needs starlight or a beam | which course families are offered; thrust against weight | mostly (`Ship`, RK9 power); throttle and restarts not |
| Thrust against weight at a named world | can it land under power, can it lift off | worked out in `ship_at_world` and LR1 |
| Structure limits: most g along the axis and across it, most load on the legs, most pull in each boom or tether | hard burns, landing, standing on the ground, spin | not as facts; to come from part strengths in the builder |
| Heat shield: area, how much heating and total heat it takes, nose radius | entry, braking in the air | yes (`Shield`, `Aero`) |
| Shape in the air: drag area, lift, wings, chutes | entry, runway landing | yes |
| Legs or gear, and how it lands (tail, belly, runway) | touchdown speed allowed, ground pressure | gear yes; landing pose not |
| Crew fittings: seats, couches, liquid couches, sleep berths, each with a count | the crew's g limit (8B) | no |
| Who is aboard, by species | the same; dose; months weightless | manifest (MC) |
| Shielding against radiation | dose along the track | yes (a single figure) |
| Refuel fittings: scoop, ice cracker, docking | refuel stops | yes (capabilities) |
| Sensors | what the crew knows on the way, surveys at stops | partly (sse-sense) |
| Spin: which parts turn, at what radius | spin gravity, the pull in the member, turnover time | no (8C) |
| Mounts: what is carried, where, what can be released | staging, landers, drop tanks | yes (CM1, CM2) |
| Weapons, as ranges and loads | range rings only; no combat here | rings built |

**The hauler follows from that list with no special rule.** A million-tonne ice hauler asked to land on an Earth-like world gets its answer from four sums already in the kernel or named above: its engines' thrust is far under its weight there, so it cannot hover or lift off; with no shield it cannot survive the entry; its legs and frame, sized for a few hundredths of a g, fail under one g standing still; and the ground under its feet fails too. The builder's "What can it do?" asks `can_fly` and shows those reasons in words, worst first. The designer never forbids the build; it says what the ship is for. Emptied of cargo and fuel the same ship gets a different, honest answer.

## 10B. The history of spaceflight, flying (Alex, 29 Nov 02:19: "will we see the missions on the history of spaceflight once all of this lands?")

**Yes, and mostly from step 1 alone.** A recorded flight is a flight log like any other, so the same reads (TV3) and the same Tracks layer (TV5) draw it. A historic mission never goes through the planner: its log says where it went, so the one-slingshot limit of question 14 does not apply to it. Voyager 2's four flybys are four recorded arcs, each solved between two dated meetings.

What the optional Sol today pack holds, counted on main (1,277 logs):

| Pieces | Count | Position today |
|---|---|---|
| Orbits (round Earth, the Moon, a planet, the Sun) | 2,542 | yes |
| On the ground | 594 | yes |
| Docked | 535 | yes, with what it is docked to |
| Arcs solved between two dated meetings (cruises and flybys) | 134 | yes, but solved again on every read (TV1 keeps the answer) |
| Placeholder stretches with words only ("falling to Luna", "around the Sun", "ascent", "entry", "powered descent") | 79 | **no** |
| Gone (burnt up, struck, lost) | 440 | an end, with a date |

Events: 799 launches, 571 landings, 362 entries, 252 flybys, 82 splits, 21 burns.

So with TV1, TV3 and TV5, and the pack loaded, the ruler at any date shows every craft in orbit, cruising, landed or docked, with its track: Voyager 2 swinging past four planets, Cassini to Saturn, the stations going round, stages falling away at their splits.

What does not show yet, and what each needs:

1. **The 79 placeholder stretches** (the fall to the Moon, upper stages left round the Sun, short ascents and descents). The pack needs elements for each, or the stretch is drawn as a dashed "not recorded" join between its ends, said as such. Proposed as pack work, **RS3b**, by the spaceflight pack thread.
2. **Ascent and descent as flown** (the first twelve minutes of a launch, Eagle's powered descent). These need RS5's ascent block and the descent march run on the craft's own figures (CM9, CM10). Until then a launch is a cut from the pad to the parking orbit.
3. **Accuracy.** Big burns and flybys only: the pack's own measure against Horizons is 0.4 to 5% of the distance from the Sun in cruise for most craft, worse for a few (MESSENGER 23%), and low orbits drift. The tracks are honest in shape and date, not to the kilometre. A recorded-track piece (`Track`, a Horizons file) exists in the log as a yardstick only; drawing from it directly for the showcase craft is the route to exact paths, and is a pack choice (question 19).
4. **Seeing them at all in True.** At real scale every craft is a point of light or nothing; Chart and Wireframe are where the history reads.
5. **The film.** A recorded landing can play as a flight film (section 9.3) only where the pack has the descent's figures; Apollo 11 and Curiosity are the first candidates, through CM9.

The "SSE4 says" line (CM10) is separate and later: the same mission flown by SSE4's own sums beside the recorded one. That is where chained slingshots in the planner would matter.

## 11. Packages

Small, in order. "Area" is the golden area; none is expected to move the core golden except where said.

| Package | What | Needs | Owner (proposed) | Golden |
|---|---|---|---|---|
| **TV0** | This note, status file, START-HERE row | | this thread | none |
| **TV1** | Position on every piece: planned coasts keep their solved elements, torch and between-stars closed forms, spiral checkpoints; ends-meet check; `flight_log` `where_at` answers for all kinds; solved arcs no longer re-solved per read | | travel (kernel side) | area `nav` |
| **TV2** | Real ends: escape from and capture into a kept parking orbit; frame hand-over at the sphere of influence; `party.at` read from the log | TV1 | travel | area `nav` |
| **TV3** | Reads for drawing: `flight_track {construct, from, to}` (points per piece, marks, pencil or ink) and `ships_at {system, at}`, both by audience; declared as lines in base-time | TV1 | travel | area `nav`, `time` |
| **TV5** | Ships and the Tracks layer on Chart 2D and 3D; follow a ship; mounted on the chart with the range rings | TV3 | chart room | none |
| **TV10** | The itinerary and flying on the clock: stops list, Fly commits, Skip to arrival, fuel drawn at burns, course change mid-flight | TV2, TV3 | travel | none |
| **TV7** | Flight formulas as named Equations, family `sse.flight` (RK3's travel share), with braking distance and suicide-burn height added; cited | | kernel | **core lane** if any output moves |
| **TV6** | The Flight HUD layer for the followed ship, every figure with "Why?" | TV5, TV7 | chart room | none |
| **TV4** | Flight marks into `happenings` | TP6 | kernel | area `time` |
| **CM3, CM5, CM6** | Budgets across mounts, the staging block, the sequence (as designed in the compound ships note) | CM1, CM2 on main | manifest, kernel, travel | as that note |
| **TV8** | J6 part 2: programs travel through the planner, tick at their marks; the due list; the seen-or-unseen check, seen red first | TV1, TV4, CM6 | kernel | area `kernel` |
| **TV9** | The ship-roles pack (explorer, courier, miner, trader, patrol, pirate) and each ship's card showing state and next step | TV8 | pack thread with travel | none |
| **TV11** | Wireframe at system and ship scale (the view styles note's first step) | TV5 | renderer | none |
| **TV12** | Ships in True: point of light by real brightness, the plume-light block, chase and ride-along cameras | TV3 | renderer with light | none (block cited) |
| **TV13** | The flight film: shots as data on the journey mechanism, clock-paced; the descent moved onto the campaign clock; glow driven through the descent | mock-up accepted; TV6, TV11 or TV12, TP7 for pacing | renderer, landing, Run desk | none |
| **TV14** | `can_fly`: the verdict op for the builder's spec and "What can it do?", reading the ship through the one list of section 10A (structure limits and crew fittings named when missing) | TV2; CM5 for staged ships | travel with the builder thread | area `nav` |
| **TV15** | The course offer, presented as the flight computer: destination and aim on arrival (Hold, Dock, Land, Fly past with a release), the path and strip picture on every row, named families, the three dials (push, fuel to spend, risk accepted) on `plan_route` and `plan_voyage`, the burn-coast-burn block, every hazard dated on the course, the recommendation that says which wish decided it; every row carries its manoeuvre's real name and four short facts (how it burns, travel time, best used for, why offered or not); the bi-elliptic transfer as one cited block, offered only where it beats Hohmann (proposed); Route and Voyages show the list | TV7 for the block | travel | area `nav` |
| **TV16** | Slingshots: the flyby leg-maker, one pass, powered pass where it pays; "by way of" a named place | TV1 (the hyperbola piece), TV15 | travel (kernel side) | area `nav` |
| **TV17** | Crew limits: tolerance curves per species, equipment parts that move them, the ship's limit derived from who is aboard; replaces the entry-only curve | manifest (MC) for who is aboard | manifest thread with travel | area `nav`; core lane if `ship_at_world` lines move |
| **TV18** | Spin gravity: the block; spin on a part, a construct or a boom-held pair; pull in the member feeding truss mass; angular momentum in the conservation check; release from a spinning arm; the builder's Spin reading | CM1, CM4 on main; CM13 part masses | kernel with the builder thread | area `compound` |
| **TV19** | Drive kinds as one description deciding which course families a ship is offered | CM13 | pack thread with travel | none |
| **TV20** | The place picker (section 8D): op `places_for`, the chart's pick mode with one-press closing-in, the list beside it, verdict and reason on every place; kinds: orbits (low, synchronous, high, chosen), L-points, constructs, sites and any ground point, a dive into deep air, a point in space | TV14, TV15; FH8 and FH9 for the picture inside a giant (the dive itself does not wait); the free camera's framing (FC) | travel with the shell | area `nav` |
| **TV21** | Another star as a destination: the computer chains flight to the drive's start point, the pack's between-stars piece and the flight in | TV10, TV20; the local galaxy map (P7) | travel | area `nav` |
| **RS3b** | The pack's 79 placeholder stretches given elements, or drawn as a stated "not recorded" join | TV1 | spaceflight pack thread | none (pack data) |
| **RS5** | Ascent through air: its own short design after CM5 | CM5 | travel | later |

Order. **Step 1** (ships visibly travel with tracks): TV1, TV3, TV5. **Step 2** (fly A to B to C on the clock): TV2, TV10, with TV7 then TV6 beside them. **Step 3** (other ships on autopilot): CM3, CM5, CM6, TP6, TV4, TV8, TV9; this is the long pole, because it waits on three unstarted packages owned elsewhere. **Step 4** (the film): the mock-up, then TV11, TV12, TV13. TV14 can follow TV2 for single ships and grows with CM5. **Beside steps 2 and 3**, each on its own: TV15 (the biggest change to how travel feels, and it needs nothing unbuilt but TV7), then TV16, TV17, TV19; TV18 with the builder thread whenever it has room.

Later, not in these packages: ships sensing each other between ticks and chance crossings; escort formation; players' course requests (V8 part 5); n-body for ships; beamed legs (RK5 part 2b); chains of several slingshots; the wobble of a turning spinning ship; combat.

## 12. Questions for Alex, each with a recommendation

1. **Flying takes clock time.** "Fly" commits the plan and the clock carries the ship; "Skip to arrival" jumps the clock and stops for anything due. Today it is an instant cut. Recommended: yes.
2. **True shows ships at their real size.** A distant ship is a point of light at its real brightness; "Ride along" gives the close view; nothing is enlarged. Chart and Wireframe are where ships are always readable. Recommended: yes.
3. **Unseen ships do nothing between marks.** All chance (storms, failures) is drawn when a piece is written, never while watching, so seen and unseen give the same history. Recommended: yes.
4. **Ships meet only by plan in 4.0**: at a shared place or a planned rendezvous. Chance crossings in deep space are not looked for until later. Recommended: yes.
5. **Two-body flight in 4.0**, patched at each end, registered as a fudge; the fresh n-body later. Recommended: yes.
6. **Release Wireframe now** (held since 22 Nov "until it makes most sense"), as the players' flight screen and the base for the in-universe looks. Recommended: yes, first step only.
7. **A mock-up of the flight film and the flight HUD before TV13 is built**, on Fable, as with the ship builder. Recommended: yes; it is the one piece here best judged by eye.
8. **Start step 1 now** (TV1, TV3, TV5) without waiting for the sequence, the programs or the marks. Recommended: yes.
9. **Move `happenings` (TP6) and CM3, CM5, CM6 up**, since other ships on autopilot wait on all four. CM3, CM5 and CM6 were asked on 28 Nov. Recommended: yes to starting them.
10. **Players see only tracks their crew has sensed**, and always their own ship's. Recommended: yes.
11. **The whole log is kept for ever**; the chart draws the current voyage and the one before unless asked for all. Recommended: yes.
12. **One verdict op (`can_fly`) for the builder's spec**, so "What can it do?" and the real flight are the same sums. Recommended: yes.
13. **Courses as a short named list with three dials** (push, fuel to spend, risk accepted) in place of V3's modes and sliders; the list reorders and never empties. Recommended: yes.
14. **Slingshots: one flyby per leg in 4.0**, chains of several later (the search grows fast). Recommended: yes.
15. **Past the crew's limit is allowed**, with the chance and kind of harm said per person, never refused. Recommended: yes.
16. **Spin gravity in 4.0** as the block, spin on parts and boom-held pairs, the pull sizing the truss, and release from a spinning arm; turning a spinning ship is a time cost only, the wobble not modelled. Recommended: yes.
17. **Structure limits come from the parts**: each part kind carries a strength, the builder sums the weakest path, and a journey reads the result (most g along and across, leg load). Until parts carry strengths the verdict says "structure limit not known" in place of a number. Recommended: yes; the builder thread to add strengths with the part masses. Accepted. How the first figure is worked out (Alex, 29 Nov 03:03, asked whether a reasonable limit can be had from what we hold): along the thrust, at each join between parts, the mass on the far side of the join from the engine times the acceleration, over the load-carrying cross-section there (a tank's or hull's wall, or the alloy share of a truss), against the allowed stress of that material. The join that gives way at the lowest acceleration sets the limit and is named ("the radiator booms bend first"). The data is already held: wall materials carry tensile and yield strength in the master data sheet, tank walls are sized from them with safety factors (`sse.ship.wall_stress`, `packages/renderer/src/ship-walls.ts`), and trusses are a share of their volume in the strongest alloy of the year (PR 761). What is new is the walk along the ship and a cross-section for each join. It is an estimate and says so: no bending, buckling or vibration at first, so long thin ships read stronger than they are; that shortfall goes in the fudge register. Across the axis, leg load and boom pull follow by the same sum once along-thrust works.
18. **Species tolerance and couch figures** start from a published human table and your 10 g for liquid couches, marked unverified, and are checked when the paper search returns on 1 Dec. Recommended: yes.

19. **Historic missions draw from their logs as they are** (solved arcs, honest to a few percent), with exact recorded paths for the showcase craft a later pack choice. Recommended: yes.

Added 1 Dec for section 9.4 (the players' screen), not yet answered:

20. **The players' flight screen opens as Wireframe from inside**, with gates, horizon and figures, and the GM can send any other camera or style. Recommended: yes.
21. **Players can change camera, style and HUD ticks on their own screen, never the clock.** Recommended: yes.
22. **On the shared screen the course list shows only when the GM opens it to the table**; a seat with flight controls always has it. Recommended: yes.
23. **Crew-role seat layouts (pilot, navigator, engineer) wait** until the single shared screen works. Recommended: yes.

Added 1 Dec for section 8D (one flight, end to end), not yet answered:

24. **The destination picker is the existing chart in pick mode with a list of the same places beside it**, not a new map. Recommended: yes. **Answered 1 Dec 22:38: yes, as one shared component**, also used by the GM's move of a construct to anywhere.
25. **Places out of reach stay visible, dimmed, with the reason and the way out; the GM may still send the ship, a player may not.** Recommended: yes.
26. **A point in space is held beside a named body by default** (with its fuel cost stated); a free point at a date is the other choice. Recommended: yes.
27. **A giant dive supplies the facts for hiding (depth, cloud above, in each band of light) and leaves "was it seen" to the sensing rule.** Recommended: yes. Alex, 1 Dec 22:38, asked whether the views while sinking into a giant are worked out: designed and accepted (From here, track FH), not built; the renderer today draws giants from outside only.
28. **Another star as a destination is its own later package (TV21)**, after the in-system flow is working. Recommended: yes.

## 13. Not in this design

- Ascent physics (RS5): its own design after CM5.
- Combat, pursuit and evasion; weapons beyond the range rings that exist.
- The economy that would drive traders.
- Deck plans and interiors (ruled out in the compound ships note).
- Any named ship from film, television or games; any hand-piloting.
