# NAV5: places a GM marks by hand

Thread "Build on-planet navigation by map", 9 Dec 2026. V3 importer gaps 3 and 9 (named places on a world's surface),
handed to this track by the coordinator on 7 Dec. Built on the collapse engine's R0b (`make_thing` and the authored
`place` level, packs/base-surface/levels.json, branch claude/project-thread-2vo3xt), which merges first.

## The model (agreed with the collapse engine, 7 Dec)
- A place is one thing of the authored `place` level: `make_thing {address: "<body>/feature:@<slug>", level: "place",
  facts}`, how `authored`, kept by the edit that makes it. Its key follows the kernel's authored-key rules (lower-case
  letters, digits, inner dashes, at most 48); `placeKey` in ui-contract makes one from the name, unique on the world.
- Facts: `feature.kind` (shared with generated features; the map offers `PLACE_KINDS`, free text accepted),
  `place.lat`, `place.lon` (degrees), optional `place.size` (m, across). No units in names.
- Its name is the one `rename` on its address (layer `common`), not a fact of its own, so renaming a place is the same
  act as renaming a crater. A made place has no date, so its name is set from time 0.
- Nothing new reads places: `resolved_system` already carries each made thing's facts, with `name.common` and
  `thing.level`, by address. Kernel test `a_made_place_reads_back_in_the_system_with_its_typed_name`.
- A landed craft names the place it stands at by address: the flight log's `State::Landed` gains an optional `place`
  (skipped when absent, so every existing log reads and writes byte for byte as before; test
  `a_landing_names_its_place_by_address_or_not_at_all`). Its latitude and longitude still say where it is.

## On the screen
- Land's map lists a world's places first, as diamond pins, and a press goes there like any point.
- The GM (the kernel op needs `gm`) gets "Mark a place where I stand": a name and a kind, then `make_thing` and
  `rename` through the one write door (players' screens follow), and the map reads the system again.
- Fixed on the way: Land read its world again whenever the scene was rebuilt, and the scene is rebuilt after every write,
  so any write (a place marked, a name typed, a flight logged) sent the GM from the ground back to choosing a site. It now
  reads the world again only when the chosen world's address or kind changes.

## Checks
- ui-contract points-of-interest tests (places from facts, ordering, replace on a new read, keys).
- tests/ui/surface-map.e2e.mjs marks "Port Test", sees it pinned and leading the list, then hops as before.

## Not here
- Players seeing a place: a seat never reads the record; places reach players as the GM discloses them (secrets and
  visibility), as every other thing does.
- The ship place picker (`places_for` `known` sites) listing made places, and a landing writing `place`: the flights
  owner's, now that the field exists.
