# VS3: real stars as voyage ends

Status: built 27 Dec 2026, thread "Plan voyages between placed systems". The Solar System, Tau Ceti and 40 Eridani can be the ends of a voyage, at their real distances. Joined 28 Dec 2026 to the third group of pieces, after the sky's north was put right (PR 1432).

## What changed
**A star says where it was measured to be.** A pack's star may carry seven facts, as a star catalogue prints them: `system.sky.right_ascension`, `declination`, `parallax` (or `distance`), `creep_east`, `creep_north` and `receding`. Sheets may state them in degrees, mas, mas/yr and km/s. A direction with no distance is refused. A star that states none is placed as before.

**Its place is worked out in one file**, `crates/sse-kernel/src/sightings.rs`, from the Sun's place along the sky's own axes. Six new blocks do the sums (`packs/base-physics/formulas/starpath.json`): `sse.starpath.distance_from_parallax`, `sideways_speed`, `sway_rate`, `bob_rate`, `guiding_circle` and `sway`. The path is the same kind a drawn star has, so the map, the sky and voyages all read it with no special case.

**No drawn star moves and no address changes.** A measured system takes the slot of a drawn star near its place, as an imported one does, and that star is laid at the measured place (`by: "measured"`). The Solar System stands at the Sun's place without taking a slot.

**Voyages.** `plan_voyage` takes a campaign system's own address for `from`, `to` and `home`. A link between two campaign systems now works too. `star_cell` lists the campaign's own systems when asked with `own`. The Stars screen shows them by name and offers them under From and To.

**The Hail Mary pack** gives both stars' figures (Gaia, as quoted by Wikipedia), written by its script.

**Words.** A craft adrift says the systems' names ("on the way from Tau Ceti to The Solar System"), not their addresses; a drawn star is called as the Stars screen calls it. `Ephemeris::system_name` is the one door.

**Two faults this walk found on main, mended here.** A pack's postcard with ships would not draw in another campaign, because its id has dots and an address takes none (`card-ships.ts`). And a card taken in a system the campaign has made too looked for its ship there, not among those it carries (`postcards/still.ts`).

## Checks
- `passing_tests.rs`: a drawn star's own path comes back from its place and speed.
- `sightings_tests.rs`: 11.91, 16.34 and 10.08 light years; galactic longitude and latitude, and speed along the line of sight, against the published ones; the drawn stars stay put; a ship breaks off half way from Tau Ceti to the Sun, stops, turns and flies to 40 Eridani.
- Contract area `flying`: Tau Ceti and 40 Eridani entered from sheets, seen in the local stars, and a voyage planned between them.
- `pack-systems.e2e.mjs`: the Solar System to Tau Ceti picked by name and planned on screen, and a ship's card drawn after it, in an ordinary campaign (seen red before each of the two mends).
- Seen red: with the stated place ignored, all but the refusal test fail.

## Left honest
- Drawn stars still work out their two rates in `stars.rs`, to the same laws. Moving them onto the blocks shifts the last digits of every drawn star, so it waits for a golden turn.
- The Sun's own motion against its neighbours is left out (F-VS3-sun-at-rest).
- Voyages still aim at where the stars are when the ship leaves; the stars' motion during the flight is left out, as for drawn stars.
- Editing a star's measured figures by hand moves it in Voyages at once; its slot follows when the sheet is entered again or "Move it" is used.
