# SSE4: an Expanse fan pack, the Expanse version of Sol (plan)

8 Dec 2026. Thread "Build an Expanse fan pack" (Opus). Plan for Alex to judge, then build. This file goes into the repo with the pack's first code, never on its own.

## What Alex asked (8 Dec 2026, 01:01 to 01:07 UTC, through the coordinator)

- "Keep the expanse ship names. Just fan content. We can create and expanse pack and not change. EVERY ship mentioned in the expanse patrolling and moving as they should." "In the expanse version of our solar system. Nice and contained."
- "Build ships to look like expanse ships in the builder. And include them in the expanse pack." Then: "The yard."
- "Spec all the ships as closely to the RPG then. The books then the tv series. This is an excellent example of a world pack." "Kinda covers our near future."
- RPG books shared from his Drive. "Don't copy slavishly but get all the rough ship designs right. Also all the facts in there to populate sol system to match exactly and set the date to the start of a typical campaign." "I.e. if it's referred to on the book."
- "Add humorous descriptions hinting at fun events in the TV series etc. Just on jokes to giggle. Like on SSE3 but I am sure you can do better."

## 1. The short answer

1. **One pack, `frunkq.expanse-sol`**, free fan content, kept in the repo at `store-packs/expanse-sol/` like Sol today: never built into the app, never an `sse.*` pack, never sold. Alex publishes it on Explorers. It opens on the real built-in Sol, adds the Expanse places, factions, ships and their flights, and sets the date.
2. **Sources in Alex's order: RPG, then books, then the TV show.** Every figure carries its source (book and page, novel, or episode). Facts and figures only. No text, art, deck plans or logos.
3. **Ships are real designs built in the Yard from parts**, shaped like their Expanse counterparts, so the kernel works out their sums and marks them honestly. The Epstein drive is a **Fictional** part. The physics answers it and never forbids it. Ships the parts can't shape yet start as `stated` designs, and each is redrawn from parts as the Yard gets the shapes.
4. **Moving ships need one new capability, a standing beat.** Today a ship can fly an itinerary committed through the one flight door (torch legs exist), but nothing repeats one. A beat is a repeating itinerary that the kernel stretches over the clock. It is the simplest kind of ship program, and any pack can use it (Traveller patrols, trade lanes). Sized in section 6. Recommended over pre-baking years of flight logs into the file.
5. **It doubles as the Yard's first real test**, and its realistic parts seed the Yard's Inner system and Fusion sets.

## 2. Where we are on sources

| Source | Read? | What it gave |
|---|---|---|
| RPG core rulebook (66 MB) | **No.** The Drive connector refuses files over 10 MB and gives no text | Needed for: size table, standard ship classes, Sol populations, timeline, default campaign date |
| Abzu's Bounty | about three quarters (chapter 6, Luna, missing for the same reason) | 8 ships with stats, about 35 places, travel legs |
| Ganymede Insurance Job, Salvage Op, GM screen, map sheet | all of them | combat bands, weapon table, travel table (brachistochrone at 0.3, 1, 7 and 12 g, which the kernel's torch course reproduces exactly) |
| Novels | from public summaries and memory, marked H/M/L | about 60 named ships, classes, book dates |
| TV show | partly (the fan wiki is blocked from the cloud) | about 40 ships, about 50 places |

Notes are in project files `sse4/expanse/` (facts in our own words, with page references). They stay out of the repo.

**Asked of Alex:** copy the core book and Abzu's Bounty into `C:\Development\sse4-project-files` (read through the folder access already granted), or split them under 10 MB.

## 3. The date

"The start of a typical campaign": the RPG adventures sit just after Eros, around the start of Caliban's War. The novels and the show open in **2350** with the Canterbury. The core book states its own default, and once it is read that wins. Until then the working date is **early 2350, before the Canterbury is lost**, because:
- the most named ships are alive then (Canterbury, Donnager, Scopuli, Anubis, Tachi);
- Eros, Thoth and Anderson are as the setting opens;
- every later event can be played forward from there.

## 4. Ships across thirty years (the timeline)

"Every ship mentioned" runs from 2350 (Canterbury) to 2390 (Laconian Magnetar class). Not all of them can be flying at once. Recommended:

- **In service at the start:** flies its beat from the first day.
- **Built later in the setting** (Pella, Barkeith, the Laconian ships): in the pack as a design, with a dated arrival at its canon yard (Callisto, Tycho, Bush yards), which the GM can delete.
- **Canon losses are not scripted.** The Canterbury does not die on its own; the GM's story does that. The pack carries a "canon timeline" the GM can switch on, which adds the dated events (losses, renamings, the Nauvoo becoming the Behemoth).
- **Ships seen only beyond the Ring** stay as designs in the pack, with no flights. The pack is Sol only ("nice and contained").

## 5. What goes in

### 5.1 The Expanse version of Sol (places)

As constructs on the real bodies, with owner, population, role and source. The first list (to be checked against the core book):

| Where | Places |
|---|---|
| Earth and Luna | UN in New York, Baltimore; Lovell City; Bush shipyards; Mao Station; Lagrange stations (TSL-5) |
| Mars | Olympia, Londres Nova, Mariner Valley (yards), Hecate Base, Innis Shallow, Hellas; Phobos and Deimos stations; Opportunity Shipyards |
| Belt | Ceres Station (about 6 million, spun, Star Helix), Eros (about 1.5 million), Tycho (mobile yard), Pallas (refinery), Anderson (refinery), Vesta, Hygiea; Thoth (hidden) |
| Jupiter | Ganymede (domes, mirrors, the Belt's food), Callisto (MCRN and UN yards, Port Hampton), Io (lab, hidden), Europa, Himalia (closed waystation) |
| Saturn | the rings' ice fields, Phoebe (research), Titan (Corley Station, resort domes), Prometheus (ice station) |
| Outer | Titania research station; the Ring site, as a marker with no traffic until the canon timeline brings it |
| Venus | the Eros impact, canon timeline only |

**Changing a real body:** in the setting, Ceres was spun up to give gravity inside. That is an edit to a real world, carried as an authored, flagged fact in the pack. It is never a silent change to built-in Sol.

### 5.2 Factions

UNN, MCRN (Home Fleet at Mars, Jupiter Fleet), the OPA and its factions, Star Helix, Protogen, Mao-Kwikowski, Pur'n'Kleen, Pinkwater, AnnanSec, CPM, and later the Free Navy, Transport Union and Laconia. Each is one tag set and a colour. No logos.

### 5.3 Ships

About 100 named ships from books and show, plus about 15 from the RPG adventures, all marked with their source. That count rises once the core book is read. Each ship has a design, a faction, a home port and a beat. Unnamed fleets ("Duarte's lost fleet", "six stealth frigates") are left out unless a source numbers them, in which case they appear as numbered hulls.

Classes to draw first, since most named ships hang off them:

| Class | Navy | Size (source order) | Look |
|---|---|---|---|
| Corvette (Tachi/Rocinante) | MCRN | 46 m (TV); RPG to read | stacked decks on a keel, keel railgun, 2 tubes, PDC blisters |
| Frigate (Coronet) | MCRN | 45 m, crew 4 to 16, 2 tubes, 6 PDCs (Abzu's Bounty p.33) | as above, broader |
| Donnager-class battleship | MCRN | **700 m (Abzu's Bounty p.34)**; about 500 m (books); 475 m (TV) | long tapering spine, hangar decks |
| Scirocco (assault cruiser) | MCRN | TV term only | |
| Truman class / UN battleships (Agatha King, Thomas Prince) | UNN | to read | blunt, heavier, older |
| UN destroyer (Arboghast) and corvette (Ravi) | UNN | to read | |
| Ice hauler (Canterbury) | civil | 1,000 m, crew 55 (show material); RPG Gigantic, crew 128 (Abzu's Bounty) | long spine, ice clamped behind a drive |
| Nauvoo / Behemoth | OPA | about 2 km | spun drum sections |
| Racing pinnace (Razorback) | civil | to read | needle |
| Laconian Magnetar and Storm | Laconia | no figures | grown-looking, built later |

Where sources disagree the RPG wins, and the others are listed on the card ("books about 500 m, show 475 m").

### 5.4 Parts (with the Yard)

Agreed with "Build the Yard's part and design formats" (8 Dec): parts are named under the pack's maker segment, the engine states thrust and exhaust and `check_part` marks it, weapons go on the existing `weapon` block with `does`, there are part rules like `couches_past_g`, and `made.stated` covers ships not yet built from parts.

- **In this pack (Expanse-only):**
  - the Epstein drive, Fictional (the energy balance says so, in a sentence);
  - the juice couch, with the rule "crew in couches past N g";
  - the PDC, keel railgun and torpedo tube;
  - the stealth hull coating, Fictional where it claims more than real coatings do;
  - the spun drum and the ice clamp.
- **For the Yard's own sets (Alex: "kinda covers our near future"):** keel spine, deck stack, reaction mass tank, fusion reactor, radiator and docking collar. They are built so the Inner system and Fusion sets can take them as they are. Until those sets exist, they ship in this pack, and later the pack `requires` the set instead.

### 5.5 Descriptions

Every ship and place gets one or two lines of fresh in-jokes for fans: a sly hint at a TV or book moment, never a quoted line. Examples of the tone:
- Canterbury: "Old, slow, and the only ship on the haul with a working coffee machine. Nothing ever happens on the Cant."
- Rocinante: "Martian-built, salvage-claimed, and named after a horse belonging to a man who fought windmills."

Nothing jokey goes near anything in "In memory". Real-world disasters in the setting (the rock strikes on Earth) are stated plainly.

## 6. Making them move: the standing beat

**Today:**
- A ship flies when a flight is committed through `commit_flight`. Its legs are torch, coast, spiral, orbit, docked, landed and adrift pieces.
- Sol today shows that a pack can carry finished flight logs.
- Nothing repeats. Nothing plans a next leg on its own: J6 programs and TV8 "programs that travel" were proposed and never built.
- The RPG's travel table is plain flip-and-burn, which the existing torch piece already flies.

**Option A, pre-baked logs.** A script in the pack plans each ship's legs through the kernel for a window (say 2350 to 2360) and writes them as logs.
- Quick, needs no kernel change, and the ships move as asked.
- But the file grows big, roughly 100 ships × 500 legs. Past the window the ships stop. And a GM who moves one ship breaks its whole log.

**Revised 8 Dec 10:07 after Alex's steer** ("the flying themselves is a flight plan with various aims... the bones should be in there already", "autopilot in V3"). The beat is not a new kind of piece. It is **V3's autopilot carried onto V4's bones**, which already exist:
- the itinerary (`canfly::Stop {to, aim}`, where an aim is hold, dock, land or fly past);
- the one flight door, `commit_flight`, with torch legs;
- `can_fly`, which judges every stop;
- the voyages design's five verbs.

What V3 had and V4 lacks is a short list. A construct carries standing orders:
- stops with aims and hold days;
- `repeat` (loop the route, or run it once);
- a planning horizon (commit this many stops ahead);
- `tardiness`.

**Roles (Alex, 10:08: "a miner acts differently to an explorer acts differently to a patrol or pirate. Not sure if it is all in place yet").** It is not in place. Voyages design 5.1 and TV9 propose role programs, and none are built. This pack covers roles in three steps:
- **Patrol and transport:** fixed stops on a loop, with tardiness.
- **Miner and explorer:** a stop may be `pick` instead of a place. The pick rule is pack data, as in V3. A miner picks the best source of its resource, an explorer the nearest place not yet visited.
- **Pirate, and a patrol that chases:** both react to ships they sense. That needs J6 role programs, which this pack does not fake. It is sized as later work: a program chooses the next standing order from what the crew has been shown.

As the clock passes the last committed stop, the kernel commits the next stops through `commit_flight`. Everything downstream (`flight_now`, chart, HUD, fuel, change and cancel) is then unchanged. The words "standing beat" below mean these standing orders.

**Option B, a standing beat (recommended).** A new kind of log piece, `beat`, holds:
- `stops`: places, each with a dwell;
- `accel_g`: cruise acceleration;
- `start_s`;
- an optional `until_s`.

The kernel expands it lazily into ordinary torch and docked pieces for any time asked. It walks the legs forward from the start and keeps them as kept results ("save the middle work"), so each leg is solved once. `flight_now`, `ships_at` and the chart read it the same as any other piece. Changing a beat, or committing a flight over it, ends the beat at that second, just as a replacing commit does today.

| | |
|---|---|
| Kernel | one `State::Beat` arm (stops, dwell, accel_g, tardiness, seed), the expander in `sse-nav`, read by `flight_now`, `ships_at`, `flight_track`; kept results by leg; fuel per leg from `ship_sums` (a beat with too little delta-v is told so and parks, steer never stop) |
| Tests | an area golden in `areas/flying.jsonl`; a gate that a beat expanded at year 10 equals the same beat walked leg by leg; no core golden move expected |
| Screens | a ship card line "On a beat: Ceres, Pallas, Tycho, every 23 days", with End beat; GM edit through the existing place picker |
| Size | about one builder day; touches the flight op arms (`ops/flight.rs`), so coordinate with whoever holds flights |
| Cost at play | about 100 ships × about 30 legs a year, each a closed-form torch solve, solved only when a time is looked at |

**Tardiness (Alex, 8 Dec 10:06: "military ships and bobs mining co do run differently").** Carried over from SSE3's autopilot, which read it as an idea, not as code. Each beat has a `tardiness` between 0 and 1. A dwell lasts `dwell × (1 + tardiness × draw)`, where `draw` is a seeded deterministic number in [0, 1) for that leg, so a replay or a scrub always gives the same lateness. Only time spent stopped is stretched. A flyby is never late, and the burn itself is physics, never stretched. The default comes from the owner, through the pack's faction table (SSE3's scale: military 0, government 0.1, corporation 0.25, consortium 0.5, independent 0.6, pirate 0.75, owner-operator 1). A beat can override it. It is read from faction data, never from a tag, so the "tags never feed" ruling holds. The ship card shows it as "on time", "relaxed" or "Bob's time", and later programs can read it as discipline. In the Expanse pack: MCRN and UNN patrols 0, Star Helix 0.1, Pur'n'Kleen haulers 0.25, Belter rockhoppers 0.6 to 1.

Beats are the "go and hold" verb from the voyages design. Real programs (pirate, trader, a patrol that chases) can later choose the next beat. That piece is J6 and is not in this pack.

**Patrols as beats, from the setting:**
- MCRN Jupiter Fleet circuits the Galilean moons.
- MCRN Home Fleet holds around Mars.
- UNN Home Fleet holds around Earth and Luna, with a squadron out to Saturn.
- Star Helix patrols Ceres space.
- Ice haulers run from Saturn's rings to Ceres and Pallas.
- Food runs from Ganymede to Ceres.
- Ore runs from Callisto to Mars.
- Tycho tenders work the Belt.


## 6A. Second gap: putting named things in named places

A pack today can carry templates and dressing rules (TG13): candidates the GM adopts or holds off one by one. It cannot say "Tycho Station is here, the Donnager is there, flying this beat". Placed things live in a campaign file (`sse.campaign-save/2`), which Explorers already serves and which pins its packs.

- **(a)** Dressing rules aimed at one named body each: works today, but the GM adopts about 50 places and 100 ships by hand.
- **(b) Recommended:** two files published together. The pack `frunkq.expanse-sol` holds parts, designs, factions, templates, calendar and descriptions. A campaign "The Expanse, 2350" holds Sol with every place and ship already placed, on its beat and at its date, and pins the pack. One click on Explorers opens it. This is how the V3 examples are already going (the importer will point Sol Expanse's file at this campaign).
- **(c)** A new pack key for placed things: a bigger change to the pack contract during the lock-in, for no gain over (b).

## 7. Packages

| | What | Needs |
|---|---|---|
| EX1 | Places and factions, the date, the descriptions, the ruling row; ship designs as `stated` with sourced figures; the pack bundles and loads | the core book read; Yard formats (hours away) |
| EX2 | The standing beat in the kernel, and every ship given its beat | Alex's choice of option B |
| EX3 | Parts and ship shapes built in the Yard, replacing `stated` one class at a time (corvette, frigate, hauler, Donnager, UN battleship, Nauvoo first) | the Yard's bench (YD2), or the builder's palette meanwhile |
| EX4 | The canon timeline switch, with later ships' arrivals | EX1 |

To match Alex's "fewer PRs": EX1 and EX2 go in one PR, and EX3 and EX4 in a second.

## 8. Ruling

New ruling row: "No named ships from film, TV or games" is relaxed for this free fan pack only, in Alex's words above. The pack is free, credited as fan content, not built in, not featured, never sold. The rule still holds for everything we ship and feature.

## 9. Questions for Alex, each with a recommendation

1. **The date:** the core book's stated campaign start, and early 2350 (before the Canterbury) until it is read? Recommended: yes.
2. **Later ships:** dated arrivals that the GM can delete, with canon losses off unless the "canon timeline" switch is on? Recommended: yes.
3. **Moving ships:** build the standing beat in the kernel (option B, about a builder day), not pre-baked logs? Recommended: B.
4. **Pack id `frunkq.expanse-sol`, in `store-packs/`, free, published by you?** Recommended: yes.
5. **Ships beyond the Ring** (Laconia and the colony worlds) included as designs with no flights? Recommended: yes.
6. **Pack plus a ready-placed campaign** (section 6A, option b), published together on Explorers? Recommended: yes.
