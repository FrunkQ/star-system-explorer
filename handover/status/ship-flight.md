# Status: ships flying between places, seen and remembered (track TV)

Owner thread: "Design ships flying between places" (Fable, review and design only, opened 29 Nov 2026) for the note. No builder yet; builders add their own rows here when the coordinator names them.
Design: `design/SSE4-ship-flight-design.md`, **PROPOSED 29 Nov 2026, not accepted**; its nineteen questions (section 12) are with Alex. TV is a code only, never shown in the product.

What it is, in one line: the planning for ship travel is on main (courses, voyages, entry and landing, the flight log, mounts), but nothing flies: a ship on a planned course has no position, no main view draws a ship, "Fly" is an instant cut, programs cannot travel and nothing wakes an unseen ship; this track gives every log piece a position from its own stored numbers (so a ship is revisited only on a course change), draws ships and tracks in every view style, flies an itinerary on the campaign clock, offers courses as a short named list with three dials, adds slingshots, crew g limits and spin gravity, and names what a journey reads from a ship.

Only the owner thread edits this file. Packages are in the note's section 11.

| Package | State | Owner (proposed) |
|---|---|---|
| TV0 the review, the note, this file, the row in START-HERE | done 29 Nov | this thread |
| TV1 position on every piece; TV2 real ends; TV3 `flight_track` and `ships_at` | proposed | travel |
| TV5 ships and the Tracks layer on the chart; TV6 the Flight HUD layer | proposed | chart room |
| TV10 the itinerary, flying on the clock | proposed | travel |
| TV7 flight formulas as named Equations (RK3's travel share) | proposed; core lane if outputs move | kernel |
| TV4 flight marks into `happenings` (needs TP6); TV8 programs that travel (J6 part 2); TV9 ship-roles pack | proposed; wait on TP6, CM3, CM5, CM6 | kernel, pack thread |
| TV11 Wireframe; TV12 ships in True; TV13 the flight film | proposed; TV13 needs a mock-up accepted first | renderer, landing, Run desk |
| TV14 `can_fly`, the verdict the builder's spec asks | proposed | travel with the builder thread |
| TV15 the course offer and three dials; TV16 slingshots; TV19 drive kinds | proposed | travel, pack thread |
| TV17 crew g limits from species and fittings | proposed | manifest thread with travel |
| TV18 spin gravity for parts, constructs and boom-held pairs | proposed | kernel with the builder thread |
| RS3b the Sol today pack's 79 placeholder stretches given elements or drawn as a stated join (note section 10B) | proposed | spaceflight pack thread |
