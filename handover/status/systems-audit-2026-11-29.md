# Audit: which systems are finished, partly built, designed only, or assumed but missing

Written 29 Nov 2026 by the thread "Audit which systems are unfinished", at Alex's ask (12:27 UTC):
"our biggest risk is actually forgetting systems that are not fully developed yet and assuming they are... we need
to get the systems settled before we start building more content." Read and report only: no code changed.

Checked at `main` 2d7b422a (PR 769). Sources: every file in `handover/status/` (63), the design notes in
`handover/design/`, the decisions and fudge registers (`scripts/registers.py --print`), the project memory's list
of unowned items, and then the code itself: the kernel's op list (`crates/sse-kernel/src/protocol.rs` `ops()`,
162 ops), searches of `crates/`, `packages/` and `packs/`, the git log on main, and `.github/workflows/ci.yml`.
Not done: no test suite was run, nothing was looked at in a browser, and the Explorers repo was not read. Where a
line below says "checked", it was checked in the code; where it says "status says", it rests on a status file.

**Answered 29 Nov 12:49 UTC: Alex said yes to all nine questions** ("Agree to all your recs. But let's fold in other
missing stuff before continuing. We will stumble across additional things we will need to close out our physics
loops and our render loops... we'll adopt those as we come to them", cmsg_01GfHXPYo5jriztTyorb19BHNAXNcvVZuepsWqTVzS3G4T).
The nine rulings are rows `2026-11-29-audit-1` to `-9` in `handover/decisions/0020-rulings-during-the-build/`.
Section 7 is now the living "settle before content" list: add to it as new gaps turn up.

## 1. The short answer

- The **foundations are real and broad**: the kernel (packs, flows, chronicle, branches), formation, surfaces,
  climate and weather, light, fields, life's boxes, navigation, the record, the view contract and screen documents
  are on main and tested. Most of what is built is built properly, with fudges written down.
- What is **not** settled is a set of **cross-cutting mechanisms** that many designs and content plans quietly
  lean on. Six matter most, because content is already being planned on top of them:
  1. **Time between two dates** (`happenings`, TP6): no op exists, yet the Run desk clock, the ship flight design,
     the transient flashes and "what is due" all read it.
  2. **Events you can ask for by place and time**: the galaxy's supernova and burst events exist (G6) but no op
     lists them for a region and window, and nothing outside a site's history reads them.
  3. **Things that vary in brightness** (XO19 pulsating stars, BX4 novae and Type Ia): designed, not built. Checked:
     no light-curve op, no instability strip, and the binary code says in its own words that what a white dwarf
     does with the gas "is not worked out yet".
  4. **Packs as a product** (SP1 to SP13): accepted 27 Nov, none started. Packs today load and stack, but kind,
     prerequisites, pins, updates, Make a pack and Publish do not exist. And a pack **cannot replace a built-in
     block's formula** (ER3 not built), only a flow, which limits what a "new physics" pack can change.
  5. **Ships as compounds that fly** (CM3 budgets across mounts, CM5 staging, CM6 travel, and the whole TV flight
     track): nothing flies on the clock; no position on a course, no `flight_track`, no `can_fly` op. Historic
     craft and the ISS growing from modules sit on these.
  6. **Heat inside worlds** (HF2, HF4b.2, HF4c, HF6): surfaces still read heat made, not heat lost; tidal heat uses
     one shared response; the melt step is held off main. Io, Mars's field, Earth's inner core and many surface
     looks follow from this.
- **Status notes are mostly honest but often stale.** At least 14 files say "nothing is built" or "PR open" for
  work that is on main, and a few say "done" for things only partly there (section 3). Nobody is claiming finished
  systems that are fake; the danger is the other way round: notes that read as the latest word and are not.

## 2. Systems that other work assumes, but which are missing

Each row: what is assumed, who assumes it, and what the code holds today (checked unless marked).

| Missing system | Assumed by | What is there today |
|---|---|---|
| `happenings` op (TP6): marks between two dates from lines, streams, voyages, rules | Run desk clock "what is due" and "Jump to a date" (TM3b, built against an empty reply: `ui-contract/src/due.ts`, `CampaignClock.svelte` "empty until TP6"); ship flight TV4; transient flashes; TP7 pacing | No op. The UI shape exists; the kernel half does not. |
| Clock object `sse.clock/1` and whole-second screen clock (TP3) | Picture clock, eclipses, flight, every view that asks the kernel for "now" | Not built. The screens still keep time as a years double (about 30 s steps at a star's age); TP2a moved only Sol's door and `birth_s`. |
| Path-free ageing (TP5) and follow/jump/window (TP8) | Binaries (BX2 part 2 "a supernova is a jump"), tidal orbits HF6.3, look-aheads | Not built. Ageing in two legs still differs from one (the audit's proven case). |
| Event listing by region and window from G6 | Transient flashes on maps, night-sky Y5 "a supernova as a new star", CC7 events to systems | `cell_events` and `column_events` exist in `sse-cosmos/src/events.rs`; only `site_history` and the galaxy chronicle read them. No op. |
| Light curves (XO19), novae and Type Ia (BX4) | Transient flashes (Cepheids, recurrent novae), the star gallery's pair life line (BX7), nova drawing (BX8) | None. `sse-time/src/pair.rs` stops at "began feeding... (novae) is not worked out yet". |
| Remnant physics B3 and pulsar fields MF11 | XO10 to XO12 (pulsars, wind nebulae, magnetars on screen), SC3 (neutron stars and holes in the class gallery), the coloured white dwarf showcase (ND1 sits inside B3) | Not built. A neutron star gets a class label and pulsar timing in the planet survey, nothing else. B2 (stellar winds, Wolf-Rayet) also unbuilt: XO14, XO15 and Cepheids in real galaxies wait on it. |
| Store pack system SP1 to SP13 | Every content pack plan (Traveller, Sol today, Paper spacecraft, Astrophage, detail expansion packs RW8, ship parts packs CM16 to CM18, paid packs PP and PK) | Nothing of SP built in the app. Explorers has done SP14 to SP17 (its halves). |
| A pack replacing a built-in block (ER3) | New-physics packs (ND, Astrophage), edits reaching everything | Not built: "a pack can replace a flow, not a block" (ER status). 161 formula blocks and 13 Rust blocks are compiled in. |
| Ship travel on the clock (TV1, TV3, TV10, TV14) | Historic craft flying, ship broker's landing and "can it fly" verdict, the players' flight screen, the flight film | Planning is on main (courses, voyages, entry and landing, the flight log, mounts), but no op gives a ship's position on a course, `flight_track`, `ships_at` or `can_fly`. "Fly" is a cut. |
| Compound ship budgets, staging, travel (CM3, CM5, CM6) | Historic craft (Saturn V stages, ISS growing), TV4, TV8, the full builder CM14, CM8 | Not started. CM4's conservation check says propellant terms "arrive with CM3". |
| Heat lost read by surfaces (HF2); melt (HF4b.2); tides from each world's own state (HF4c); moon orbits marched with heat (HF6) | Io's sulphur look (21% sulphur because Io gets 0.43 W/m² against 2 to 3 measured), plumes, RW16b lumpier moons, HV2 and HV3 screens, VP-P1 hot ground (needs HF5b), life's vents | HF1, HF4a, HF4b.0, HF4b.1 and HF7.0b are on main. HF4b.2 plus HF7.1 are parked as patches (Venus gains a field, Mars's dies early, Earth's inner core too young). Nothing reads `sse.tides.maxwell_response` yet. |
| Oxygen history (F2 hydrogen escape, F3 pyrite burial, L2-feed) | Every life date on Earth, LE5 spread, LE6a recovery, Life screen stories | Built on a branch, held (four fixture tests red, Alex's call). Main carries known fudge F1: oxygen arrives about 2 Gyr early. |
| Cover stories, precision `told` (SV5) | Atlas gaps and redaction (AT5), Minerva writing from covers (SV7 part 2), the Traveller pack's own "Known to" rungs | Not built (checked: no `told` precision in `sse-observe`). |
| Read nebulae from a star's life line (O3b's next step) | Star jets and shells in True (SG5b); remnant nebulae on maps | `star-shells.ts` drawing code exists but no view mounts it; `read_nebulae` answers only for stars it is handed. |
| Megastructures as objects | Shade SH5 (megastructure shadows), constructs past the "megastructure line" | Only a label: `station-design.ts` says "A megastructure..." when a hull would need more than the best material. No object kind. |
| Mantle and star field books (CC3, CC6, RW11) | Real Milky Way pack (RW12), Local stars rung (GZ7), the gazetteer's star rows (GZ17), catalogue import (RW14), events to systems (CC7) | CC1 measured (on a branch), CC4 proved in scratch; nothing on main. Ring to stars closes to 0.92 to 0.97 by mass; booked core-collapse deaths about twice what drawn stars make. |
| Detail control and crowds (RW2, RW4 to RW6) | Every Solar System body (RW7's 1.6 million rows), rings by size (RB8), population filters (RW9) | RW3 (catalogue format) and RW7a/b are on main; the Detail control, the table read and crowd drawing are not. |
| Kept campaigns receiving newer data | Any update to catalogues, base packs or physics | Not designed beyond ER7 and ER10 ("kept results stamped and worked out again"); PR 707 only flags it. |

## 3. Where status notes say more, or less, than the code

These are the places a reader would be misled. Each owner thread should correct its own file (only the owner edits
it); the coordinator may want to send them this list.

Says less than is built (stale):
- `ship-flight.md` and START-HERE: "PROPOSED, not accepted", "no builder yet". Alex accepted all 19 questions on
  29 Nov 02:26 UTC. Still true that nothing is built (TV6 on main is a design edit only).
- `grand-zoom.md`: GZ5 and GZ6 "accepted, not started", and "Nothing is built". `galaxy.md` and the code show GZ5
  parts 1 and 2 and GZ6 parts 1 and 3 done, GZ1, GZ2, GZ12, GZ13, GZ15, GZ15b and GZ15c built. GZ8 reads both "in
  PR" and "On main (PR 716)".
- `flourish.md`: FL2 and FL4 "built, PR open". Both are on main (git log: `FL2`, `FL4 and FL7`).
- `heat-flow.md`: HF7.0b "in review". Merged in PR 758.
- `melt-and-heat.md` and `tidal-orbits.md`: "Nothing is built". HF4b.0 and HF4b.1 are on main.
- `true-air.md`: TA4, WS3b, WS5c "PR pending" or "PR open". All are on main.
- `weather.md`: W-synoptic "built, PR open". Merged.
- `heat-screen.md`: HV2b "in review". On main with LE-U1.
- `time-scales.md`: TP1b "in review (PR 676)". On main.
- `compound-ships.md`: CM16 "in review". On main.
- `star-look.md`: SG7 "built locally... PR after 658". On main (`sse-activity/src/regions.rs`).
- `life-energy.md`: LE1 to LE4 "built, PR with LE2". Merged (PR 687).
- `edits-reach.md`, `real-catalogues.md`, `ring-and-belt-editing.md`, `conserved-chain.md`: each opens with
  "Nothing is built" while its own table lists built packages (ER1, ER1b, ER2, ER11a; RW3, RW7a, RW7b, RW16a;
  RB3a). CC1 is said to be measured; its test file is on a branch, not on main.
- `ring-and-belt-editing.md`: RB1 "needs the ring structure job merged". `ring_structure` with authored zones is on
  main (VP-R3 part 2), so RB1 can start; it has no owner.
- `formation-screen.md`: passing-star lines "need GZ13 and GZ2". Both are on main.
- `trailer.md`: on hold since 25 Nov waiting for five things; at least PR 418, 488 and PC2 parts 1 and 2 have
  landed. The hold list needs re-reading, not the hold lifting.

Says more than is built, or reads as finished when it is not:
- `light.md`: O3 "nebulae from causes" is done as a kernel op, but no screen calls `read_nebulae`; SG5a's drawing
  code is unused (the star-look file says so honestly; the light file does not).
- `across-tracks.md`: the tags row (TG1 to TG15) has an empty state cell.
- `exotic-objects.md`: XO19 "can start now" since 24 Nov with no owner; XO5 "can start" since 26 Nov, no owner.
  Neither is wrong, but both read as moving when nothing is.
- Memory's "white dwarf cooling" as unowned is too strong: white dwarfs do cool on Mestel's law
  (`sse-formation/src/lifeline.rs`, with a fudge on A = 4). What is missing is crystallisation, atmospheres (B3)
  and black dwarfs past 10^15 years (TP9 and TP10).
- `kernel.md` "not yet in the message API: resolve, query_feasible, sift, subscribe": `sift` is now an op.
- `view-controls.ts`: Wireframe is one of the four view styles everywhere, but only the size comparison and Land
  draw it; every other view says "later". The ship flight design makes Wireframe the players' flight screen.

Tests that are not watching:
- 38 of the 92 browser tests (`tests/ui/*.e2e.mjs`) are not in CI, including editing, view-controls, galaxy,
  route, voyage, surface, switchboard, playbook and reference. Two of them are known red on main (editing at the
  chart drag, view-controls on Galaxies nearby). A system covered only by those tests can break without anyone
  seeing it.

## 4. System by system

States: **Working** (on main, used, tested), **Partly** (some packages on main, named gaps), **Designed** (accepted
note, nothing or almost nothing built), **Missing** (assumed, no design or no owner). The state is the code's;
remaining packages are named so nothing is forgotten.

### Kernel and foundations
| System | State | What is left |
|---|---|---|
| Packs, stacks, flows, chronicle, branches, harness (K1 to K10) | Working | |
| Record, logic, boxes, triggers, intents, programs (J1 to J7) | Partly | J6 part 2 (programs that travel: pirate, patrol), J6b (programs over a time jump), J8 turns and held orders, J9 interface (approval queue, program editor). The chart room still has to switch to the kernel intent registry (J5 log). |
| Master data sheet and Look up (MP) | Working | Many rows still unsourced (liquid methane and ethane absorption, SO2 frost, other sulphur forms, N2 and CH4 ice); MP22's empty CI stub waits on Alex's yes. |
| Edits reach everything (ER) | Partly | ER1, ER1b, ER2, ER11a built. ER3 (packs replace blocks), ER4 (sheet's fast table), ER7 (caches by physics hash), ER8 to ER10 (marks, "Physics changed here", saves carry edits), ER12, ER13. Ledgers: about 84 files read the sheet directly, 96 sites read shipped settings. |
| Time pipeline (TP) | Partly | TP1, TP1b, TP2a, TP4, TP4b built. TP2, TP3, TP5 to TP9 released, not built; TP10 needs a design. Galaxies stop at the present (not in the fudge register, per the audit). |
| Conserved budget chain (CC) | Designed | CC3, CC6 to CC13. Holds GZ7, GZ17's stars, RW11 to RW14. |
| Citations check (CR) | Partly | Batches paused until 1 Dec (1,231 unchecked); CR5 "make the check fail" ready, not switched. About fifty melt, tidal, mantle water and chain figures are from memory until then. |

### Stars, galaxies and the cosmos
| System | State | What is left |
|---|---|---|
| Cosmic web, haloes, galaxies, rings, nuclei (G0 to G6) | Working | Voids hold about 40% of matter against 15% measured (fudge). |
| Galaxy histories, dark matter (GH0 to GH4, DM1 to DM6) | Partly | GH5 globular clusters onward. |
| Grand zoom and places (GZ) | Partly | GZ3 lower ports, GZ4 short form, GZ7 Local stars, GZ8 Galaxy 3D's port, GZ9 to GZ11, GZ12b, GZ14 tilt, GZ16 Motion layer, GZ17 gazetteer. |
| Night sky (Y) | Partly | Y0 to Y4 built; Y5 sky drawn with nebulae and "a supernova as a new star", Y6 instruments, Y7 catalogue to resolve, Y8 real-sky pack, Y9 deep-time sky. |
| Star life lines, classes (F0, STC1, SC1, SC2, SC5) | Working | A 0.26 Sun red dwarf is drawn swelling to a giant (formation screen finding, unowned). |
| Stellar activity: spots, flares, ejections, prominences, regions (O10, SG1 to SG7) | Working | Prominences and regions still on double dates (TP1 follow-up). |
| Binaries (BX) | Partly | BX1, BX2 part 1, BX3 on main. BX2 part 2 (lone stars' deaths as jumps, core golden), BX4 to BX8. |
| Exotic objects (XO) | Partly | XO1 to XO4, XO17, XO18 parts 1 to 3 built; one view draws a black hole. XO5 to XO16, XO19, the rest of XO18 and XO20. B2, B3 and MF11 underneath them are unbuilt and have no status rows anywhere. |
| Nebulae (O3, O3b, O4) | Partly | Kernel describes them; no screen draws them; no "nebula march" through time. |
| Transient flashes (accepted 29 Nov) | Designed | Needs the event listing op, XO19, BX4, and a shared flash layer. |
| Real catalogues and the real Milky Way (RW) | Partly | RW3, RW7a, RW7b, RW16a built; RW1, RW2, RW3b, RW4 to RW6, RW8 to RW15, RW16b (held), RW17. |

### Worlds
| System | State | What is left |
|---|---|---|
| Formation (F0 to F9, F10a to F10c screen) | Working | "Change the story" needs branching a formation from a stored moment. Planets in pairs (BX6) not built: companions get no disc or planets. |
| Surfaces (S0 to S7, S16a, S14a, IG, SW1) | Partly | S16a parts beyond 1, S14a cave survey, S15, S2b, S9, S10, S14b, map export. |
| Heat inside worlds (HF, melt, mantle water, tidal orbits) | Partly | See section 2. HF2, HF4b.2, HF4c, HF4d, HF5, HF5b, HF6.1 to HF6.5, HF7.1. |
| Magnetic fields (MF) | Partly | MF0 to MF2, MF3 part 1, MF6, MF7, MF9 built. MF3 field history (`read_field_history` "waits on MF3"), MF4, MF5, MF8 air loss by channel, MF10 to MF13. |
| Climate and weather (W, WS) | Working | W7c part 2d, W8 part 3, W10 to W12, rain drop size, wave damping, MF8; locked worlds are one zonal climate, not day and night. |
| Co-orbitals (CO) | Partly | CO1 built; CO2 to CO5. |
| Shadows on climate (SH) | Partly | SH1 built; SH1b to SH6. |
| Small bodies, rings (SB, VP-R) | Partly | SB5, VP-R4, VP-R5; only system True draws the kernel ring (size comparison, class gallery, Body globe and Land do not: "waits for the merge of the three drawing paths", unowned). |
| Ring and belt editing (RB) | Designed | RB3a built against a fixture; RB1, RB2, RB3b, RB4 to RB9 unowned. |
| Life (L, LE) | Partly | Boxes, `life_view` on chart worlds, LE1 to LE4 on main. Oxygen chain held (section 2); LE5, LE6a, LE-U2 not started; `life_view` takes no dials, so the Life board's knobs are read only; a catalogued Earth can lose the oxygen draw (question with Alex). |
| Naming (NM) | Partly | NM4 call sites, NM5; galaxies still read "Halo N". |
| Composition and resources (MP6 to MP8, TG11) | Working | Catalogued Sol compositions (Mercury reads 23% iron like every catalogue body). |

### Travel, ships and play
| System | State | What is left |
|---|---|---|
| Routes, voyages, ship at a world, flight log (V8, T3, S5, HW1) | Working | Aerocapture as its own candidate, beamed legs (RK5 2b), HW3, HW4, the join at a system edge. |
| Ship flight (TV) | Designed | Everything, TV1 to TV19 and RS3b. |
| Compound ships and builder (CM) | Partly | CM0 to CM2, CM4, CM7, CM13, CM14a to d, CM16 part 1 on main. CM3, CM5, CM6, CM8 to CM12, CM14 later, CM15, CM17, CM18. |
| Power, flow, sizing (RK3, RK9, RK13) | Partly | A kernel op sizing tanks, holds and crew room; TV7 flight formulas as Equations. |
| Fog of war and sensors (RK14, O9, RK11) | Partly | RK14 part 2 (marks as grants), RK15 sensor screens, RK16 counters. |
| Manifest and crew (MC1 to MC9) | Working | Crew limits by kind of being (with FT2). |
| Landing run-through (LR) | Working | Lamps lighting the ground; landing legs and pose. |
| Run desk, Playbook, Switchboard (PB, RD) | Partly | PB3 rest, PB4 previews, PB10 onward. |
| Three desks (TM) | Partly | TM4 part 2, TM5, TM8, Run's first-visit True. |
| Secrets and visibility (SV) | Partly | SV1 to SV3 built. SV4 table ledger, SV5 cover stories, SV6, SV7 part 2. |
| Future tech (FT) | Partly | FT1, FT2, FT5, FT6 built; FT7, FT8, tech ladders. |
| Traveller pack (X3, TG, WBH) | Partly | MP16 counted measures ("Jump-2"), RK16 pack side, social lines. |
| Real spaceflight pack (RS) | Partly | Logs and crews built; RS5 ascent, RS6 shapes, RS7 missions on the ruler, RS8 part 6, RS3b's 79 placeholder stretches. |
| Roll call and In memory (SH1 to SH9) | Partly | SH4, SH7 part 2, SH9. |
| Territory (OV) | Partly | OV5, OV6, OV10, OV12. |

### Screens and pictures
| System | State | What is left |
|---|---|---|
| Renderer True, finish, tiers, ladder (R, VP1 to VP6) | Partly | VP4 part 3, VP3 parts 2b and 3, VP-S1, VP-S2 (waits on XO13), VP-P1 to VP-P4, VP-A4 part 2, the Body globe on the shared finish. |
| Stirred giants (WS) and flourish (FL) | Partly | WS5, WS5b, WS6; FL3 (after PR 739), FL5's seam, FL6. |
| Picture clock (CLK) | Partly | CLK2b, CLK3. |
| Postcards (PC) | Partly | PC2 stills of the galaxy and Land; PC6 part 2; PC8 waits on Explorers and Alex. |
| From here: views and sounds inside worlds (FH) | Designed | Nothing built (checked: no `read_from_here`); the builder thread START-HERE called "the first thing to do on the new account" was never opened. |
| Atlas (AT) | Partly | AT5 (needs SV5), AT8 part 2. |
| Store packs (SP) | Designed | See section 2. |
| Sound (N) | Partly | N1 engine built; N4 Listen with FH13. |
| Trailer | On hold | Its hold list needs re-reading. |

### Not designed, or designed with no owner (verified from the memory's list and extended)
- Megastructures as objects (and their shadows): no design note of its own.
- Nebulae as a kernel step through time, and remnants drawn on maps.
- XO5, XO6, XO10 to XO12, XO19 (and B2, B3, MF11 under them).
- RB1 onward; ER3; TP6 and TP10; CM3, CM5, CM6; HF6.1; CC3; RW2; RW7 remainder; RW16b.
- "What is interesting here" GM list (CC11's first cut could start; no owner).
- Merging the three drawing paths (system True, size comparison and class gallery, Body globe and Land).
- Great Red Spot sizing; prominences on exact dates; black hole HUD labels; sky positions from a third world.
- Sky-wide event listing for maps (new, from the flashes design).
- Keeping a saved campaign up to date with newer catalogue data or physics (beyond ER7 and ER10).
- Planets in pairs (BX6) and a companion's own disc.
- Mass unit rounding a 10 km asteroid to zero (memory), still unowned.

## 4A. Decided by Alex, written only in old notes, in no current plan or status

The old account's memory (`handover/memory/`, frozen 25 Nov) and some design notes hold rulings that no status
file carries as a row with an owner. These are the easiest things to forget. Each was checked against
`handover/status/` and the code.

Since 29 Nov (question 9) every row has an owner or a release in the last column.

| What Alex decided | Where it is written | State today | Owner or release (29 Nov) |
|---|---|---|---|
| Every known star type, hypotheticals marked, appearing by themselves when conditions allow (19 Nov). Plan: star census packages B1 to B6 | `handover/memory/star-types-and-one-body.md`, `handover/design/SSE4-star-census.md` section 3 | Only B1 is a status row (proven core, "in progress"). **B2** (horizontal branch, AGB, carbon stars, Wolf-Rayet, LBV, **variables by instability strip**), **B3** (white dwarf types, neutron star physics, pulsars, magnetars, hole spin, **supernova and nova events**), B4 (blue stragglers, X-ray binaries, R CrB), B5 (protostars, Pop III, dark stars) and B6 (black dwarfs, iron stars) have no rows and no owner. XO19 and BX4 are partly the same work under other names. | `status/star-census.md` (opened 29 Nov): B2 variables with "Build pulsating variable stars" (XO19); B4 with "Draw binary mass transfer and flares" (BX2 part 2, BX4); B3 first, owner to be opened; B5 and B6 after. |
| Coloured white dwarfs as Orac's real test (22 Nov) | see section 5 | ND1 inside B3 unowned. | ND1 stays with "Build SSE4 proven core" (`status/proven-core.md`), waiting on B3 in `status/star-census.md`. |
| Megastructures: "constructs are just constructs"; a megastructure is a construct with physics blocks attached (thrust blocks for a stellar engine), no special case; a short design note by the Traveller thread with the kernel thread, late in stage 5 (23 Nov) | `handover/memory/sse4-megastructures.md` | No note written, no row. The current memory lists it only as "unowned". | Thread "Design megastructures as objects" (opened 29 Nov, question 7): the design note now, building later. |
| The Local Arm from measured positions (Reid et al. 2019), yes 25 Nov | old memory index | Referred to in four status files ("until a Local Arm lands", CC3 "before the Local Arm fix"), but no row, no package code and no owner. One code mention only. | Thread "Fix Local Arm dust physics" (the thread that found CC3's offsets), with CC3 in `status/conserved-chain.md`; release 4.0, since the glow test and bright-star counts wait on it. |
| Life's evolution track E, accepted 21 Nov ("Evo - go for it"): soil "SO important" as first-class state with weatherers and decomposers (E4), guild traits, extinction and branching (E5), biomes forming naturally (E6), further chemistries (E7) | `handover/design/SSE4-evolution-design.md`, `handover/memory/sse4-evolution-design.md` | No status file. E0 and E3 are done (kernel status). E4 to E8 have no rows; the life from energy track (LE) covers some of the same ground and puts more in 4.1, but nobody has said which E packages it replaces. | Release 4.1 (dynamic life). The life energy thread ("Build life's energy baseline") says which E packages LE replaces before 4.1 work starts. |
| Repo tidy-ups, yes 23 Nov: split `sse-kernel/src/lib.rs` and `shell/src/App.svelte` once the run-through lands; remove `sse-atoms/src/test/` once golden checks are trusted | `handover/memory/sse4-repo-tidy.md` | Not done, no owner. `lib.rs` has grown from 5,900 to 8,917 lines and `App.svelte` from 2,700 to 2,854; the 16 old test copies are still there. The App split matters for the interface refresh (section 6). | Release 4.0 beta, as the first step of the interface refresh (section 7 item 10); the `sse-atoms` test copies go when the golden checks are trusted. No thread yet. |
| Older questions to come back "when work reaches them": class thresholds, a hycean class, colour per class, the Night chart accent (25 Nov) | old memory index, "Waiting on Alex" | Not in any current question list. | The coordinator puts each back on Alex's list when its work starts: class thresholds and hycean with the star and planet class threads, the Night accent with the chart room. |
| Mappadux carry-over (24 Nov: the routing comes back into Mappadux one day) | playbook design section 16, `handover/memory/mappadux-carry-over.md` | Written down in a design; nothing to build now. Recorded here so it is not lost. | After 4.2; nothing to build in SSE4. |
| A 4X game pack ("On the Expansion of Space"), assessed 19 Nov as needing a generic game layer (turns, sealed orders, ledgers, about ten packages) after the Traveller pack | `handover/memory/4x-pack-assessment.md` | Only J8 (turns and held orders) exists as a row; the rest is not planned. A 4.2 question. | Release 4.2 (RPG): the generic game layer after the Traveller pack; J8 stays with the kernel thread. |

## 5. Orac, Minerva and Tars (the built-in agents)

Design: the agents track (`status/agents.md`), the new-physics demo (`design/SSE4-new-physics-demo.md`,
`design/SSE4-equation-block-design.md`), Orac's handbook (`packages/agents/src/orac-handbook.json`), the atlas
design's sections on Orac and Minerva, and the Ovid notes (`docs/ovid-agents.md`). Code: `packages/agents/` (about
3,700 lines: the panel, three tabs, the provider loop, Orac's targets, the PDF reader).

What they are, as built: bring-your-own-key agents (any OpenAI-compatible or the three named providers; keys stay
on the device). **Orac drafts documents, it does not write code.** Every draft is checked by the same validator the
GM's own editor uses before it can be accepted, and accept goes through the GM's own path.

- **Orac, built (A2 parts 1 to 7, ND4, AT11, AT16, SV7 part 1):** drafts of physics change requests, lenses, atom
  issues, styles, player screens, symbologies, data views, programs, story sifters, boxes, game tables, data sheet
  substances, triggers, object templates, reveals, Atlas editions, margin note sets and interface kits. It reads a
  paper (PDF in the browser) and plans in words first. Draft kinds in the code: answer, atom_issue, base, box,
  data_view, edition, kit, lens, note_set, physics, program, reveal, screen, set_known, sifter, style, substance,
  symbology, table, template, trigger.
- **Orac, not built:** ND5 (one job as a set: boxes, a flow change that adds and wires nodes, light-table and sheet
  rows, accepted together with one Undo), ND7 export as a pack, the side-by-side preview on screen, filters and
  shaders in its catalogue, and anything that changes a GM screen. ND9 (the Astrophage and Taumoeba rehearsal) and
  ND10 (the film) wait on ND5, ND2 parts 2c and 2d (a spectrum on a wire), ER3 and the life blocks.
- **Minerva, built:** narrative from one audience's scene, every number checked, secrets never sent; Guide's notes
  as GM-only drafts. **Not built:** writing from cover stories (needs SV5).
- **Tars, built:** support from the help passages and the kernel's "why?", every answer cited; works with no key.

So the two showcases Alex named (coloured white dwarfs; Astrophage) are **not possible yet**: they need ND5, B3
(white dwarf atmospheres), ND2 2c and 2d, and ER3.

**Orac's big test, and where it is written down.** Alex, 22 Nov: "the real test" is coloured white dwarfs from
Hollands, Gänsicke, Tremblay and Koester 2026, "Any colour you like: the diverse chromaticities of white dwarfs",
RASTI 5, 1 to 34, doi:10.1093/rasti/rzag069 (CC BY 4.0). Orac reads the paper and turns it into visible, cited
blocks saved as a pack, so a white dwarf's colour follows from its own atmosphere: helium with a trace of hydrogen
loses its red, carbon dredged up from the core loses its green, and sodium and calcium from its own asteroids
falling in turn it yellow, green or blue. "Why is this star green?" is answered "its belt fell in 2 Gyr ago". The
film (video G) claims "no new code for this paper", because blocks are not code, and is shot near the end with a
real key and real cost. It is written down in:
- `handover/design/SSE4-new-physics-demo.md` (the plan, packages ND1 to ND10, accepted by Alex 22 Nov 15:23 to
  16:03 UTC, all seven questions) and `handover/design/SSE4-equation-block-design.md`;
- the build plan's section ND and milestone M9;
- `handover/memory/sse4-new-physics-demo.md` and the old memory index (frozen 25 Nov);
- `handover/status/agents.md` ("Showcases for Orac");
- the trailer storyboards, `handover/project-files/trailer/STORYBOARDS.md` section G (shot 8: "the white dwarf
  turns green").
Its state: ND2 parts 1, 2a and 2b, ND3, ND3b, ND4 and ND6's kernel half are built. ND1 (atmosphere facts on any
body that holds gas, white dwarfs included; it sits inside star census B3), ND2 parts 2c and 2d (collision pairs,
a spectrum on a wire), ND5, ND7 (save as a pack), ND8 (publish), ND9 and ND10 are not. ND1 has no status row
anywhere: the proven core file stops at B1.

## 6. The interface: which pieces stand alone, which are tangled

For the major interface refresh Alex plans once the systems are in, built from separate pieces Orac can assemble.

**What already exists as an abstraction layer.**
- One view contract, `ViewModule` (`packages/ui-contract/src/view.ts`): id, inputs, params with a schema,
  intents, view controls, switchable part controls (AT13) and `mount`. 36 of the 42 view packages export one, and
  the shell mounts them from one registry (`packages/shell/src/registry.ts`).
- Screens are documents (`sse.screen/1`, 61 in `packages/shell/src/documents/`): a layout (`chart-room`, `grid`,
  `flow`, `page`), named areas, and the views placed in them with params, a theme, a symbology and a data view. GM
  screens add themselves to the rail by a `rail` entry. Checked by `checkScreen`.
- Looks are documents too: themes and tokens (V2), styles, symbologies (V12), interface kits (`sse.kit/1`, AT14)
  with control sets and palettes, worn by players' screens (AT15).
- A small shared kit in `packages/chart-grammar/src/` (27 parts): Card, CardField, Segmented, ToolButton, Picker,
  ViewControls, TimeRuler, CampaignClock, Legend, Mark, Ink, Pencilled, KnownEye, KnownTo, Overlays, AreaKey,
  Stamp, Hatch, Settings, Lenses, FilterChain, KitControl, CompositeStack, SurveyGrid, References, ChartGround.

**What Orac can compose today:** player screens only, from player views in its catalogue, in the four layouts,
with themes, symbologies, data views, styles and kits. It cannot make a GM screen, a new layout, or a new piece.

**Tangled (would need splitting before a refresh can be built from pieces):**
- The GM frame is code, not documents: `packages/shell/src/App.svelte` is 2,854 lines and holds the bar, desks,
  lenses, depth, More, the ruler footer, dialogs, the campaign file and the object menu block (NV3 part 2 asked to
  move it to `nav/`). Around it, 40 shell components (PlaceLine 550 lines, Rail, Stage, Switchboard 892, Players
  946, MakeSystem 538, StartSheet, HelpDoor, YourData, LookAhead, AddHere, LightControl). None is a ViewModule or
  placeable by a document.
- Large views that are one file each: SystemChart (1,401 lines), System3D (1,237), Surface (1,235), ShipBuilder
  (1,133), Body (960), GalaxyChart (778), Nearby (692). Their inner pieces (the body card's figures, the HUD
  layers, the orbit box, the build tree) are not separate parts.
- Six view packages have no ViewModule and are imported as components by other views: editing (11 parts: Handles,
  Strip, Box, AirBox, MakeupBox, Reach, CouldBe, Profile, Ring, Sheet, StarChooser), flow, galaxy-3d, manifest,
  pictures, ship (ShipBuilder, ShipPlans, StationPlans and pictures).
- Four direct imports from the shell into view internals bypass the registry (FormationReplay, StarGallery, Web3D,
  Nearby).
- Number formatting is mostly centralised (`figures.ts`, ledger shrinking), but ED1a part 2c's view sweep is open.

A refresh plan that starts here would: (a) declare the GM frame's parts (bar, place line, rail, stage, card,
ruler, clock, dialogs) as placeable pieces with their own contracts, so a GM layout is a document like a player's;
(b) split the big views into named parts that a layout can place; (c) give the six non-module packages a
ViewModule; (d) add GM screens, layouts and pieces as Orac targets with the same validator rule.

## 7. What to settle before more content (in order): the living list

Content here means packs, historic craft, showcase pieces and trailer shots. The order puts first what the most
content leans on. Alex said yes to holding new content until items 1 to 6 are done (question 1), with the "safe to
carry on" list below still open. **This list is living** (Alex, 29 Nov: "we will stumble across additional
things... we'll adopt those as we come to them"): any thread that finds a missing system adds a line here in its
own PR, with an owner, and the coordinator keeps the order.

Owners as of 29 Nov: item 3 "Make time work between dates" (TP3, TP6, TP5, TP8); item 4 "Fix low heat flow in
worlds"; item 5 "Build life's energy baseline and Earth's oxygen history"; item 6 store packs SP and ER3 (no
builder thread yet); item 7 ship flight (no builder thread yet); item 8 XO19 "Build pulsating variable stars",
BX2 part 2 and BX4 "Draw binary mass transfer and flares", B3 none yet (`status/star-census.md`); item 9 none yet.

1. **Correct the status notes** (section 3). Half a day across the owner threads, no code. Until this is done,
   every new thread starts from wrong facts.
2. **Put the 38 browser tests not in CI into CI**, and fix or mark the two red ones. Systems guarded only by
   unwatched tests can break silently.
3. **Time between dates: TP3, then TP6, then TP5 and TP8.** The clock, "what is due", flashes, flight, binaries and
   tidal orbits all wait on them.
   From the controls walk (`handover/status/controls-walk-2026-11-29.md`), owner the time track throughout:
   - Row 1: dragging the ruler moves orbits only; no screen reads a system at the time in view (TP11 part 2).
   - Row 3: Look ahead's scrubber ages the star, not the planets' temperature, seas or surface (TP11 part 2).
   - Row 5: True draws today's Sun and worlds at any date or look-ahead (after TP11 part 2).
   - Row 6: Life, Cutaway, Hazard map, Sector map, World codes, Galaxy 3D never take the time.
   - Row 7: the Run desk's "What is due" always says "Nothing due" (TP6).
   - Row 8: the main ruler does not move the galaxy and web maps' own time sliders (TP8, TP10).
4. **Heat inside worlds: land HF4b.2 with HF7.1, then HF2 and HF4c.** It is the cause behind Io, Mars's field,
   surface looks and life's vents. It waits on the 1 Dec paper search.
5. **Oxygen history (F2, F3, L2-feed).** Same date dependency; every Earth story reads it.
6. **Store packs SP1 to SP9 and ER3.** Before any more pack content: what a pack is, what it needs, how it
   updates, and whether it may replace a block.
7. **Ships that fly: TV1, TV3, TV10, TV14, with CM3, CM5, CM6.** Before historic craft and the flight film.
8. **Variable light and events: the event listing op, XO19, BX2 part 2 then BX4, and B3.** Before the flashes
   layer and the white dwarf showcase.
9. **The conserved chain's star field (CC3 then CC6).** Before the real Milky Way pack, Local stars and catalogue
   import.
10. **Then the interface refresh plan** (section 6), so the refresh starts once the screens' contents stop moving.
11. **Equation blocks that really run and can be edited** (`handover/status/equation-blocks-audit-2026-11-29.md`,
   29 Nov). Of 238 physics blocks, 118 run from their formula; 72 are shown while a Rust copy runs (BX, B3a, MP6,
   MF2 and others), 37 run nowhere, 16 are Rust. No check stops new copies; callers pass numbers by position, so an
   added letter cannot be wired; there is no in-app Equation editor; compile at load is not built. Before the
   white dwarf showcase: a shrink-only copies ledger, named-fact calls with ER3, compile at load, then the general
   blocks of that note's section 6 (star history, nature's draw, interpolated tables, results on an object).
12. **One lens system** (`handover/design/SSE4-one-lens-design.md`, track LN, accepted by Alex 30 Nov;
   builder thread "Build the one lens system").
   "How am I seeing this" has seven choosers (See as, Band, Light, Composite, Exposure, the telescope's sensor, the
   globe's recipe), six places of state and four lists. Gaps, for that builder:
   - Band and Light are two controls for one question, held in step by glue; recipes paint only the flat chart,
     Composite works only in 3D and True (LN1).
   - System 3D and True draw Visible under the names Ultraviolet and Radio; the globe and the ground refuse every
     band but Visible; six views declare no bands at all (LN2, LN5, LN6, LN9).
   - Exposure is obeyed by the system view and the black hole only; the ground and globe go their own way; a
     second copy sits on the bookmark's camera with an amount that is never set (LN3).
   - A picture taken of a view (to be "Take a postcard" only, Alex 30 Nov) is a second drawing from fewer inputs, on three different paths, and is missing for stars, the
     ground, the sky, galaxies, black holes and ships; a world's postcard loses its band, aurora and the viewer's
     settings (LN4, which is PC2).
   - A seat's sensors do not limit its bands: the rule is written and nothing passes it; the telescope picks its
     band privately (LN6, LN7).
   - Wireframe looks (WF1) are unbuilt and should land on the same pattern, not as an eighth chooser.
   LN1 to LN4 before more picture content; LN2 needs the light door (LD1, PR 796).
13. **Worlds that look like their photographs** (`handover/status/picture-quality.md`, track PQ, 30 Nov; Alex
   raised it to priority). From running the kernel on the Solar System and reading today's pictures:
   - The kernel's per-sample albedo never sets a picture's brightness; icy moons draw white at albedo 0.24 (PQ3).
   - Hazes are in the weather and not in the picture: Titan's orange and Venus's cream are lost, and thick air
     draws a blue rim (PQ4, the unbuilt VP-A5).
   - Titan's weather is a thunderstorm deck over every cell (PQ5).
   - Mars's rust is worked out from a sheet row with no colour in it, over lunar soil (PQ6, after 1 Dec).
   - Lava plains are round one-tone discs; the edge roughening works only at one cell's scale (PQ7).
   - Small bodies draw as balls in the system view; four have no surface (PQ8). Soil maturity is saturated, so
     no fresh craters (PQ9).
   - No stain for dirty or irradiated ice, no nitrogen or methane frost, no Pluto haze (PQ10, design first).
   - Aurorae in the system view are still PR 659, unmerged and in conflict (PQ2).
   - Mimas is given 0.33 W/m² of heat flow and a sulphur coat (heat flow thread).
   PQ1 (every world as a portrait on Sizes) comes first: it is how the rest are judged.
   Faults found by the photo-match shoot (MATCH1, 30 Nov), with no owner yet: the Solar System never opens with
   the device clock in 1968 (Earthrise; PQ11 needs it); Vesta has no pin on the Solar System chart; on Windows
   `scripts/serve.mjs` answers "/" with 404 (a backslash path). The re-runnable shooter is
   `scripts/trailer/match-shots.mjs`; its round 2 sheets are in project files `sse4/handover-screens/MATCH2-screens/sheets2/`.
14. **Controls that do not work** (added 29 Nov). Alex: "time sliders do not work. Eg age the earth... just shows
    planets spinning with no physical changes." The thread "Find controls that don't work" is walking every control
    and writes its table to `handover/status/`; its worst rows are folded in here when it reports, each under the
    item that owns its cause (the time sliders under item 3).

Also from the controls walk, with no owner yet: row 13, everything on the Solar System waits a minute or more
behind its 42 surface reads, because the one kernel worker answers in order (a press should jump the queue, or
surfaces go to a second worker).

Also from writing the front page walks (GW2, `handover/packages/GW2.md`, 29 Nov), with no owner yet:
- **Stories in the Solar System shows the sample campaign's stories.** Story finder lists "A garden world", "Ruins of
  someone who came before" and "Danger where people live" on `body:3` (Mars's address in Sol), from Kestrel's
  authored tags. The "Find tonight's story" walk is held until Stories reads the Solar System's own facts.
- **Land on Mars shows an invented landscape**: generated landmark names ("Thuis Crater", "Mount Telhalpeak") in
  place of Mars's real features. Land works, but a visitor may take the names as real.
- **Route cannot keep a course as a voyage**, so the "Plan a trip" walk stops at choosing a course.

Also from building dirty ice (PQ10a, thread "Build dirty ice and coloured frosts", 1 Dec), with no owner yet:
- **The belts carry only the fast electrons, not the energy that reaches a moon's ground.** MF7's belts are an E^-1
  electron spectrum from 1 keV with a break near an MeV, filled to the Kennel-Petschek limit. Put through a moon's
  top 0.5 kg/m² of ground (`sse_atoms::belts::layer_power`), Jupiter's measured field gives Io 0.012, Europa 0.003 and
  Ganymede 0.0007 W/m²; Saturn's inner moons 0.00008. Measured: Europa about 8 × 10^10 keV cm^-2 s^-1, 0.13 W/m²,
  Ganymede's and Callisto's equators 2 to 3 × 10^8 (Cooper et al. 2001, Icarus, abstract read); the energy
  is mostly hot plasma (keV to tens of keV) and ions, which deposit in the top micrometres to millimetre (Paranicas
  et al. 2002, GRL; Addison, Liuzzo and Simon 2023, JGR Space Physics, ions and electrons of the same order
  at Europa; Nordheim et al. 2022, PSJ, ion pattern; Yoffe et al. 2026, ApJS, trailing face energy in the top
  millimetre). Saturn: Mimas's electron energy flux is about 40 times below Europa's (Cooper et al. 2010, NTRS),
  falling outward (Paranicas et al. 2011, PSS, doi:10.1016/j.pss.2011.02.012; 2014, Icarus,
  doi:10.1016/j.icarus.2014.02.026); all read as abstracts only. Missing: a hot plasma and an ion
  population per magnetosphere (from the moons' plasma source, which `sse_field::Body.plasma_source_kg_s` already
  carries, and corotation), giving energy onto each moon's ground by face. Until then irradiated colours on icy
  moons (PQ10a's organics, PQ10c's salt and sulphur) come out about 40 times too slow. Size: design-sized for any
  system (a plasma model, not a constant); a Solar System-only measured table would be small but is the wrong shape.

Content that can carry on safely meanwhile: anything inside one system's picture that is already backed by
kernel numbers (giants, surfaces, weather, stars' faces), the Traveller pack's data, the spaceflight pack's logs and
crews, citations from 1 Dec, and design notes.

## 8. Questions for Alex

All nine answered yes, 29 Nov 12:49 UTC (see the note at the top). Question 2 is done in CI: the `ui-more` job runs
the 38 in three groups in Chromium. Run here on main 2e0e55ed, 34 passed and four were red, now expected failures
with owners: `editing` (a locked handle never appears; "Build planet and star editing"), `view-controls` (Galaxies
nearby is 3D now but the test still expects it flat; "Build galaxy charts and histories"), `galaxy` (the home
galaxy from the web is not always a barred spiral, so the lede check fails; same owner) and `surface` (no stars
over the Land screen at night; "Build photoreal renderer", SL-night); question 4's check is `scripts/status-vs-merges.py`, run by `scripts/check.sh` as a warning;
question 8's file is `status/star-census.md`; question 9's owners are the last column of section 4A.

1. Hold new content (packs, historic craft, showcase pieces, trailer shots) until items 1 to 6 of section 7 are
   done? Recommend yes, with the "safe to carry on" list above still open.
2. Put all 38 browser tests that are not in CI into CI now, accepting slower CI runs? Recommend yes, adding them to
   the existing ui job in two or three groups, and marking the two known red ones as expected failures with an
   owner, never skipped silently. (This is a CI change, so it is yours.)
3. Open one owner thread each for the unowned mechanisms that content leans on: time (TP3, TP6, TP5, TP8), store
   packs (SP1 to SP9 with ER3), ship flight with compound budgets (TV1 to TV14 with CM3, CM5, CM6), and variable
   light and events (XO19, BX4, B3, the event op)? Recommend yes, one at a time in that order, so the core golden
   lane is not jammed.
4. Ask every owner thread to correct its status file against section 3 within its next package, and have a weekly
   check that compares status rows with the git log? Recommend yes; the check is a small script that flags "PR
   open" or "not started" rows whose package code appears in a merged commit.
5. For the interface refresh: make the GM frame and the big views into placeable pieces (section 6, a to d) as a
   design note now, built only after the systems settle? Recommend yes, written as a design note on Fable so the
   piece list is ready.
6. Should Orac be able to compose GM screens and layouts, not only players' screens, once those pieces exist?
   Recommend yes, with the same rule as today: every draft checked by the GM's own validator before accept.
7. Is a megastructure an object with its own design note (shadows, mass, materials), or does it wait for 4.1?
   Recommend a short design note now, built later, because shade SH5 and the station builder already point at it.
   Your 23 Nov ruling ("constructs are just constructs", physics blocks attached) is its starting point.
8. Bring the star census's B2 to B6 back as a status file with an owner, folding XO19 (pulsating stars) and BX4
   (novae and Type Ia) into B2 and B3 so the same work is not planned twice? Recommend yes: B3 first, because it
   carries the white dwarf atmospheres Orac's big test needs, the supernova and nova events the flashes need, and
   the pulsars the exotic objects track waits on.
9. Give every ruling in section 4A a row and an owner (or mark it 4.1 or 4.2), so nothing you decided lives only in
   the old notes? Recommend yes, done by the coordinator in one pass.
