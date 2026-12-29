# Status: ships flying between places, seen and remembered (track TV)

Owner thread: "Design ships flying between places" (Fable, review and design only, opened 29 Nov 2026) for the note. Builder of step 1 (TV1, TV3, TV5): "Show ships flying on the chart" (Opus, 29 Nov 2026), named by the coordinator. End-to-end build (1 Dec 2026, Alex: "continue working this one through to end to end completion"): kernel side "Build flight planning in the kernel" (TV2, the kernel ops of TV10, TV14, TV15 kernel, TV16, TV20 `places_for`); screens "Build the flight computer screens" (TV10, TV15 UI, TV20 UI, TV6).
Design: `design/SSE4-ship-flight-design.md`, **ACCEPTED 29 Nov 2026** (Alex: "Yes to all above and yes to those 2", all nineteen recommendations in section 12). TV is a code only, never shown in the product.

What it is, in one line: the planning for ship travel is on main (courses, voyages, entry and landing, the flight log, mounts), but nothing flies: a ship on a planned course has no position, no main view draws a ship, "Fly" is an instant cut, programs cannot travel and nothing wakes an unseen ship; this track gives every log piece a position from its own stored numbers (so a ship is revisited only on a course change), draws ships and tracks in every view style, flies an itinerary on the campaign clock, offers courses as a short named list with three dials, adds slingshots, crew g limits and spin gravity, and names what a journey reads from a ship.

Only the owner thread edits this file. Packages are in the note's section 11.

| Package | State | Owner (proposed) |
|---|---|---|
| TV0 the review, the note, this file, the row in START-HERE | done 29 Nov | this thread |
| TV1 position on every piece (solved once, stored as numbers; `solve_flight`) | done 29 Nov, `packages/TV1-TV3-TV5.md` | "Show ships flying on the chart" |
| TV3 `flight_track`, `ships_at`, `hold_flights` (the history pack's logs held beside the record) | done 29 Nov, same log | "Show ships flying on the chart" |
| TV2 real ends: escape and capture hyperbolas at a kept parking orbit, burn marks with sizes, `solve_flight` marks, op `flight_now` (the `party.at` read) | done 1 Dec, `packages/TV2.md` | "Build flight planning in the kernel" |
| TV5 ships and their tracks on Chart 2D and Chart 3D (all three draw paths) | done 29 Nov, same log | "Show ships flying on the chart" |
| TV6 the Flight HUD layer: `flight_figures`, the HUD tick boxes (Enable HUD and one tick per element), the Flight element with "Why?", light delay on the ship card | done 4 Dec, `packages/TV6.md` | "Build the Flight HUD" |
| TV10 the itinerary, flying on the clock | done 1 Dec: screens PR 894 (`packages/TV10.md`); kernel side `commit_flight`, `change_flight` (`packages/TV10-kernel.md`) | screens: "Build the flight computer screens"; kernel: "Build flight planning in the kernel" |
| TV7 flight formulas as named Equations (RK3's travel share) | braking distance and burn time done 4 Dec with TV6 (`packages/TV6.md`); the rest proposed; core lane if outputs move | kernel |
| TV4 flight marks into `happenings` (needs TP6); TV8 programs that travel (J6 part 2); TV9 ship-roles pack | TV4 proposed, waits on TP6. TV8 and TV9 are now RO1, RO2, RO4b, RO5 (ships-by-role design section 6) and no longer wait on TP6, CM3, CM5, CM6 for single ships | kernel, pack thread |
| TV11 Wireframe; TV12 ships in True; TV13 the flight film | proposed; TV13 needs a mock-up accepted first | renderer, landing, Run desk |
| TV14 `can_fly`, the verdict the builder's spec asks | done 1 Dec, `packages/TV14.md` | "Build flight planning in the kernel" |
| TV15 kernel: aim, three dials and named course families on `plan_route` (`computer`) | done 1 Dec, `packages/TV15-kernel.md`; screens with "Build the flight computer screens" | "Build flight planning in the kernel" |
| TV16 slingshots: the search and the flight computer's row | done 1 Dec, `packages/TV16.md`; flying a slingshot done 4 Dec with TV6 (part 2); "by way of" left | "Build flight planning in the kernel" |
| TV19 drive kinds | proposed | travel, pack thread |
| TV20 kernel: op `places_for` (every kind of place at a world with its verdict) | done 1 Dec, `packages/TV20-kernel.md`; picker screens with "Build the flight computer screens" | "Build flight planning in the kernel" |
| TV17 crew g limits from species and fittings | proposed | manifest thread with travel |
| TV18 spin gravity for parts, constructs and boom-held pairs | proposed | kernel with the builder thread |
| TV15 screens: the flight computer (aim, three dials, named courses with real names, the path and burns picture on every row, seat permission), Fly this through `commit_flight` | done 1 Dec, `packages/TV15-TV20.md` (PR pending kernel PR 893) | "Build the flight computer screens" |
| TV20 the place picker: one shared component (Alex, question 24) for the destination, itinerary stops and the GM's Move of any construct; the system chart in pick mode and the places list with verdicts | done 1 Dec, `packages/TV15-TV20.md` (PR pending kernel PR 893); the globe close-in for any ground point, chosen orbits and the dive's depth picker left | "Build the flight computer screens" |
| TV21 another star as a destination | proposed 1 Dec (section 8D) | travel with the shell |
| RO1 standing orders as kept values, op `fly` (can_fly + plan_route + commit_flight in one step), tardiness from discipline (ship, owner, 0.5) | done 9 Dec, `packages/RO1-fly.md`; design `design/SSE4-ships-by-role-design.md` | "Build an Expanse fan pack" |
| RO2 wakes on the campaign clock, the route program (base-ship-roles), construct-to-ship resolver | done 9 Dec, `packages/RO2-wakes.md` | "Build an Expanse fan pack" |
| RO3 to RO6 per the design (orders on the ship card, ship roles on blocks, what a ship knows, ship functions, reactive roles, long jumps) | proposed | per the design |
| P3D1 ships on players' own 3D and True view, each told as its audience knows it | built 27 Dec, `packages/P3D1-ships-on-players-screens.md` | "Show ships in players' 3D view" |
| P3D2 the same on sealed seats, the ones where secrets matter most: they have no kernel, so the GM's machine must send each what it may draw | next | the same thread, or its successor |
| RS3b the Sol today pack's 79 placeholder stretches given elements or drawn as a stated join (note section 10B) | proposed | spaceflight pack thread |

1 Dec 2026: Alex on the flight film and HUD mock-up, 19:17: "Looks good... It's coming together", and 19:19: "Push to be created. Once done", read by the coordinator as build once the end-to-end design (section 8D) is on main, which it is (PR 887). Build order for one flight end to end: TV2, TV10; TV14; TV15 (then TV19, TV16); TV20; TV7 then TV6; TV11 or TV12, then TV13. Builder threads are named by the coordinator.

1 Dec 22:38, Alex: question 24 yes, as one shared place-picker component, also used for the GM's move of a construct anywhere. The picture inside a giant on a dive waits on track FH (From here: FH1 to FH3, FH8, FH9), which has no builder; the dive's course and figures do not wait.
