# P5a: add by hand, first cut (4 Dec 2026)

Parity audit P5a (`status/sse3-parity-2026-12-01.md`, Alex 1 Dec: "we can start the 'add' soon - useful to hand craft
systems for testing"). Thread "Add systems and constructs by hand". Acceptance: "a test system can be made from nothing:
place a system, add its planets, park a ship, all by pointer". Alex's steers kept: close enough for initial population;
drag and typing stay the exact tools; constructs a placeholder until the megastructures components; humans are one
species among any (no crew assumptions here); fill in the detail; suggest, never refuse.

## What was built
- **Your systems** (`views/galaxy-chart`, GM seat on the Edit desk):
  - The map shows even with nothing placed (an empty frame round 0), and a lone system is drawn in a frame at least 10
    units across (`layoutSystems(..., minSpan)`).
  - "Place a system…" arms a ghost that follows the pointer, saying distance and bearing from the nearest placed system;
    a press opens `PlaceSystem.svelte` there: name, x, y and height typed exactly, bearing and distance from the nearest
    system, one star choice (`star-starts.json`: a birth mass and an age in its steady years, or "Let it draw"), then
    **Grow it here** (formation round that star through `adopt`; its worlds arrive, each changeable after) or **Star
    alone** (the star through the V3 importer's door, as Make a system's "Fill it in myself" does, for worlds by hand).
  - A listed system with no place gets "Place on the map" (press to put it there); a placed one gets "Add near here ›"
    (the same form, measured from it).
  - The place is one change (`commitFields`: `system.position_map_units` and the new `system.position_unit`, "pc" on a
    map that gives none, plus the typed `name` for a grown one), so Undo takes the place back; the system stays.
    `mapUnit` reads `system.position_unit`.
- **The chart** (Edit desk): a "Put a ship or station here" tool and object-menu action (`add_construct` in the one
  action list; stars, planets and landable kinds). Round the star on the flat chart the ED4 ghost comes first; resting on
  a world it catches that world ("above Mars"). A press opens `AddConstruct.svelte` (views/constructs): the packs'
  templates by kind, name, distance (AU) or height above the world (first height half the world's radius) typed exactly.
  The kernel makes it (`create` under the world or system) and one flight-log piece parks it (`parkPiece`: a circular
  orbit at the dropped angle, or a site `landed` on the world), dated the ruler's stroke; a second log entry names it.
  `ships_at` then draws it. A site needs ground, so round the star sites are held back with the reason.
- **Edit the system**: the construct placeholder is now that picker, with "Where": round the star or at any world.
- Pure helpers in `ui-contract/src/by-hand.ts`.

## Tests
- `packages/ui-contract/test/by-hand.test.ts`: the map's press and layout agree; bearing and distance; position edits;
  templates by place; the park piece; and a kernel round trip (grow and place, star alone near it, read back by
  `readCampaignSystems` with names, places and unit; a station parked round the star drawn by `ships_at` at 1.5 AU and
  60 degrees; one above a world drawn with it). Seen red with the dropped angle and with the unit read removed.
- `tests/ui/by-hand.e2e.mjs` (added to `ci.yml`, own test line): place, grow, add near here, open, drop the construct
  ghost, pick, see it on the chart, the Edit the system picker. `system-edit.e2e.mjs` follows the picker.
- `actions.test.ts` follows the new action (Edit desk lists `add_construct`; a moon's Edit line offers it, not Add here).
- Screens: project files `sse4/handover-screens/P5a-screens/`.

## Honest limits
- The kernel words a construct round the star as "in orbit around <system address>": the nav names the star by the
  system's address. Not changed here (core golden lane).
- Close systems' names overlap on the map (as before).
- Making a construct is two record events plus its log; Undo does not take it back (Ships and stations, "Take out of play").
- A construct in the shipped sample system (a fixture, not in the universe) is listed but not drawn: ships_at reads only
  systems the kernel holds. Systems placed by hand are held.
- "Grow it here" lets formation draw companions at the measured rates, so a "Sun-like" pick can come out a pair.
- Galaxy status (`status/galaxy.md`, GAP17 part 2b "next: Add near here") is the galaxy thread's to update.
