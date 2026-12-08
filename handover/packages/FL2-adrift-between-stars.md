# FL2: a ship between systems

Status: built 7 Dec 2026, thread "Make flights one planner and one clock", for the V3 importer (its mapping `sse4/designs/SSE4-v3-import-mapping.md` section 2 and section 4 item 4: `activeJourneys`, `adriftConstructs`).

V3 keeps two things the record had no place for: a journey between systems in progress, and a craft stranded off any system at a star-map position with a drift. Both now go through the one flight door (`commit_flight`).

## What changed

**A craft adrift (sse-nav `flightlog.rs`).** A new piece state `adrift`:
`{ "kind": "adrift", "at_pc": [x, y, z], "v_km_s": [vx, vy, vz], "epoch_s": t0, "from": sys?, "to": sys? }`.
`at_pc` is its place at `epoch_s` in the galaxy frame the star map uses (parsecs); `v_km_s` is its drift (left out means holding still against the stars); `from` and `to` are the systems it left and was heading for, when known. `adrift_at` moves it in a straight line (no galactic tides: a drift of 10 km/s covers about 1 pc in 100,000 years). `FlightLog::at` answers kind `adrift`, words "adrift between the stars, on the way from A to B", and the new `at_pc` field (left out for every other state).

**The door takes it (kernel `flights.rs`).** `commit_flight` accepts an `adrift` leg as a stay, open-ended unless it has `to_s`. It reaches no place, so it writes no arrive stop, and a leg that carries `tanks` is refused. Stage `adrift` in `flight_now`; the follower treats it as travelling (`party.at` is empty).

**A V3 journey becomes a voyage.** A `between_stars` leg's own numbers are opaque to the door, so a journey's ends go in as given (`from`, `to` system addresses, and `from_pc`/`to_pc` for a point end). How V3's outcomes map:
- arrive: one `between_stars` leg, `to_s` = start + duration.
- return: a `between_stars` leg back to `from`.
- strand: the `between_stars` leg up to the strand second (`to_s` = strand), then an `adrift` leg from that second with the place and drift.
- already adrift (`adriftConstructs`): one `adrift` leg; V3's map units per game second convert to km/s with the V3 map's parsec scale.

## Checks
- Kernel `flying_tests.rs` `a_craft_stranded_between_the_stars_drifts_off_any_system`: a jump between two systems then adrift commits; there is one arrive stop, not two; at the strand second and 1,000 days on the stage is `adrift` and `at_pc` has moved by the drift; an adrift leg with tanks is refused. Seen red with the arrive-stop skip removed and with the door's adrift arm removed.
- Golden: none moves (no golden commits an adrift leg).

## Left honest
- Cancelling a flight between the stars still drops the plan ahead without leaving an `adrift` piece: the kernel does not know the stars' map places there. Owner: whoever gives `between_stars` legs real map ends.
- No screen draws an adrift craft on the star map yet; Voyages shows it as under way with the kernel's words.
- PR 1027 (time pipeline): `epoch_s` inside an `adrift` state is a date (whole universe seconds, i64); its door already converts every `epoch_s` (ALWAYS_DATES), and it will add a door test with an adrift piece once this lands.
