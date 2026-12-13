# R0b part 1: authored things through the one engine

Owner: thread "Build the one collapse engine". Interface: `handover/design/SSE4-one-engine-interface.md`.

## What it does
- A level row may use key family `authored`: nothing is drawn, a thing exists only once it is made.
  `Level::check` holds such a row to no count, share, place or life rules, stock `none`, kept by
  `edit`, never by a look. A drawn row still needs its count (`count` is now optional only for
  authored rows).
- `also_facts`: other prefixes a level's things may carry (`feature` for the shared
  `feature.kind`). `Level::owns_fact` answers whether a fact name belongs to the row.
- The `place` row (`packs/base-surface/levels.json`): GM-made places at
  `<body>/feature:@<slug>`, facts `place.*` (lat, lon, at; no units in names) and `feature.kind`.
  A place's name comes from the one `rename` op, never a fact.
- Op `make_thing {address, level, facts}`: one engine record, how `authored`, kept by `edit`.
  Refuses a second make (`already_made`; change facts with `set_values`), a drawn level
  (`bad_request`), an unknown level (`no_level`), a bad authored key (`bad_address`), a wrong
  segment kind or parent kind, facts outside the row's prefixes, null facts, no facts.
- Authored keys (the address grammar RA, first part): `@` then lower-case letters, digits and
  inner dashes, at most 48 characters (`levels::authored_key`).

## Tests
- `sse-resolve` `an_authored_level_draws_nothing_and_is_kept_by_its_edit`: each bad row refused.
- `sse-kernel` `a_gm_place_is_made_once_as_one_authored_record`: made once, every refusal writes
  nothing, the 48-character key accepted. Red-checked: with the second-make check removed it fails.
- Contract area `engine`: a make, a second make, a bad key. Core golden unchanged.

## Owed
- The parent body is not checked to exist (a grown system's bodies are resolved, not facts).
- R0b part 2: catalogues and shipped samples entered by reference (moves the core golden).
