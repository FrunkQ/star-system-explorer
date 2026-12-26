# RA and R0b part 2: one address grammar, and catalogues entered by the kernel

Thread "Run the collapse engine top to bottom", 26 Dec 2026. Settles addresses and the stored record so the later levels
need not redo them. Feature ids went first, with `R2-R3-features-on-the-engine.md`. Grammar: `design/SSE4-addresses.md`.

## What it does now

- **`enter_sheet`**: one kernel op lays a catalogue's system out as facts, in one event. It replaces two mappers (TypeScript
  `solBatches`, Rust `reference::sol_batch`) that each numbered the rows. `crates/sse-kernel/src/sheets.rs` is the one
  mapping; the app, the double stars and the reference universe use it.
- **Each row stands at its own id.** Earth is `body:earth` however many worlds the sheet lists before it, so a newer
  sheet moves no address, link or walk.
- **A campaign can be brought up to date.** Without `apply`, the op only counts what a newer sheet would write, remove and
  leave. The app says so and offers "Bring it up to date". What the table changed itself is left alone. A system the
  table built is never laid over (`not_from_a_sheet`).
- **Citations are not saved twice.** The save names the sheet; each value's citation is read from the sheet by the row's id.
  Entering the Solar System: 80 events and 58,817 bytes (16,031 zipped) became 1 event and 20,797 (5,250 zipped).
- **Imported sectors**: `sys:@<sector>-<hex>`, the V3 importer's own spelling. Before, two sectors in one universe wrote
  over each other, hex for hex. A sector read again from a file that gives only its name, or only its abbreviation, finds
  the places it made. The seed is the key, so the same hex of two sectors is no longer the same world.
- **The table's keys are enforced** where an address is read (`Segment::new`). Pasted bodies and templates of a kind the
  universe makes too now take `@` keys; they took the next free number, which a world not yet looked at could own.
- **A placed system's key keeps its place.** The interface cut a long name at 40 characters, which dropped the position, so
  two systems of one long name were one address. A cut key now ends in a hash of the whole text.
- **One reader in the interface**, `address.ts`, in place of the clearest hand splits.

## Decided

- **Values are held in the save, not rebuilt from the shipped sheet.** The plan said to rebuild them. A newer sheet would
  then change a saved campaign silently; holding them costs about 5 KB zipped.
- **A catalogue's keys are plain**, the table's are `@`.
- The Atlas lists worlds outwards by the orbits its reader knows, then by address; it was by address alone.

## What moved in the goldens

Core: three lines (two sector imports and the codes read after them). Areas: a Solar System tile's address (ground, living)
and one refusal's words (engine). Epoch `crates/sse-core/epochs/2026-12-26-imported-systems-by-sector.md`.

## Tests

`sheets_tests.rs`, `sse-codes` `a_sectors_systems_keep_their_places`, `sse-core` `address`, `slug`, `kinds`;
`address.test.ts`; `fresh.e2e.mjs` serves a changed sheet and brings it in.

`shipped-addresses.test.ts`: every shipped pack's postcards and every guided walk name a row their system has. Three did not
once rows took their own ids, and only one of them turned a test red (Bug Hunt's "find a place", by luck of new weather):

- **Bug Hunt's cards** said `body:5`. Samsa's worlds keep the ids they were photographed under (`"5"` is Samsa VI), since a
  world's ground, storms and woods are drawn from its address: another id is another world.
- **The spaceflight pack's missions** said `body:2`; now `body:earth`, in the pack and the script that takes them.
- **The jungle drop walk** said `body:0`; now `body:ixora`.

"Find a place" (`find-ground.ts`) stopped at the first four places with a storm, however little it rained. It now looks on
until a storm brings 20 mm a day, the heavy rain its test asked for all along.

## Owed

Planets by rank, `shell:@ocean`, and the rest of the hand splits. Two sectors still draw over one another on the
flat map: each is laid out from its own corner.
