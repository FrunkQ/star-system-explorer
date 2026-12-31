# Store packs: notes meant only for us taken out (30 Dec 2026)

Found on the store: the Space quotes pack's description ended "(postcards design, question 7, accepted by Alex
25 Nov 2026)". A search of every string in every store pack file found the same kind of note in six more.

## What changed

Words only, in the build scripts and the files they write, and each pack's version raised by one:

- `fan.space-quotes` 0.1.2: description and note.
- `fan.expanse-sol` 0.2.2: note (who ruled it, a project file path).
- `fan.hail-mary` 0.2.6: the Astrophage bloom's source line.
- `sse.paper-spacecraft` 0.1.3: note, and Starshot's `waits_on`.
- `sse.spaceflight-parts` 0.1.7: note, and the `about` of studies, parts and rockets.
- `sse.sol-today` 0.8.5: note, `dates.about`, and the `about` of the catalogue, stations and Voyager 2's log.
- `fan.for-all-mankind-parts` 0.1.6: a base part's "(ruling 14A.6)" is dropped from the dressed copy.

## The check

`tests/ui/store-packs.test.ts`, "no store pack carries a note meant only for us": every string in every `.json` under
`store-packs/` against a short list (a message id, who ruled it, a track or package, a path in our own folders, a
design reference, how the work was done). Seen red on the packs as they were: 25 finds.

## Traps

- `scripts/spaceflight/build_logs.py` alone does not write the finished logs (later steps add to them); running it by
  itself strips events from 26 logs. The Voyager note was corrected in the file and in the script.
- Voyager 2's log comes from `tests/fixtures/flightlog/voyager-2.json`; the fixture keeps its own note, the script
  rewrites it for the pack.
- The built-in packs (`packs/`) still carry design references such as "ruling 14A.6". They are not store listings and
  changing them moves golden hashes; left alone.
- "Written by scripts/..." in a pack's note is left: it tells a reader of the file where it came from.
