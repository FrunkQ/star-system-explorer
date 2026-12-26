# SD1 to SD3: one settings door, and weather, surface, climate and nav through it

Track SD (settings door). Proposal `handover/design/SSE4-settings-door-proposal.md`, accepted by Alex 6 Dec 2026 18:56 UTC
("Yes to all": three layering rules, a bad block refuses its pack, the built-in packs are the declared floor). Built 6 Dec
2026 by the thread "Build one settings door for packs". This is ER6 (the settings half of "edits that reach everything")
given a shape and an owner.

## What a pack now reaches

Before: a loaded pack's `weather*`, `surface`, `climate`, `ground`, `landforms` and most `nav` blocks were read by nobody;
every op parsed the built-in pack. Now each is read through the door, so a campaign pack that carries one changes the
answers that read it. Proved by `crates/sse-kernel/src/settings_door_tests.rs`, one number per family:

| Family | Number changed | Answer that moves |
|---|---|---|
| weather | `weather_formations/tropical/per_year_earth` 80 to 800 | Earth's weather systems |
| climate | `climate/relax` 0.5 to 0.9 | Mars's weather climate and its surface survey |
| surface | `surface/tubes/km_per_km2` 0.05 to 0.5 | Mars's surface survey |
| nav | `nav/parking_radii` 1.1 to 3.0 | an Earth to Mars route |

Each of the four was seen red with the door taken out (the four readers pointed back at the built-in packs), and the
refusal tests were seen red with the load check taken out.

## The pieces

| Piece | Where |
|---|---|
| The key table: one row per key (91), with its rule, whether it is physics, who reads it, and its floor | `crates/sse-pack/pack-contents.json` `keys`; reader `crates/sse-pack/src/keys.rs` |
| The three rules | `whole`, `by_id`, `by_value`. Whole-block keys are the Packs screen's "one at a time" (the old `one_at_a_time` list is gone); a by-id thing defined differently by two packs refuses the stack unless the later names it in `replaces` (`keys::by_id_refusals`) |
| The declared floor | `sse_physics::floor()`: one manifest per built-in pack named as a floor, carrying only its floor keys (no flows, units or sheet). A floor may be a side file (`base-surface/ground.json`, `landforms.json`). `with_floor(loaded)` puts it under the loaded packs; a loaded copy of a built-in pack (same id) replaces the floor blocks it carries |
| The physics in force | `Physics::stack()` is the floor then the loaded packs; `Physics::settings(key)` reads it, so a key no pack carries reads the floor. The physics hash now covers the floor (it did not cover built-in settings at all) and reads `physics` from the key table (`NOT_PHYSICS` is gone) |
| Typed reads | `sse_physics::read::<T>()`: `T: sse_physics::Settings` (`KEY`, `from_stack`), parsed once per physics with the crate's own loader, the floor's outside a call |
| The load check | `crates/sse-kernel/src/settings_door.rs` `READS`: each typed read with its keys; when a loaded pack carries one of them (or a sheet, for readers that read the sheet) it is parsed at load, and a block that does not read refuses the stack naming pack, key and reason. Time settings now refuse a bad block too (the error was dropped with `.ok()`) |
| Readers moved | `sse_weather::rules::in_force()` (the weather op, the giant colours, the swap blocks), `sse_surface::settings()` (14 kernel sites), `sse_climate::settings()`, `sse_surface::ground::settings()`, `sse_surface::landforms::table()`, `sse_nav::settings()` (voyage, descent, the ship computer, nav ops), the giant lab's mix and giant settings |
| One sheet rule for settings | `sse_climate::settings::sheet` now uses `refs::sheet_of`: the stack's sheet when it is whole (it has the speed of light), else the shipped one. A teaching sheet that edits G for its flows no longer leaves the weather with no substances |
| Packs screen | notes from the same table: a by-id clash says the stack will not load until it is named in `replaces`; a key nothing reads is listed (`unreadKeys`, kernel `keys::unread`) |

## Two shrink-only checks (proposal 3.7)

- `scripts/audit-side-doors.py` has a new kind, `built-in`: `LightTable::base()`, `Model::base()`, `Reference::base()`,
  `GiantSettings::base()` and `impl Default for ...Settings / ...Params`. Its first lines were written by this package
  (86 sites in 61 files); the `settings` kind shrank from 45 sites in 31 files to 23 in 19. A kind the scan learns later
  starts its lines in that change (`NEW_KINDS`); take `built-in` off that list once this is on main.
- `packages/ui-contract/test/pack-fetches.test.ts` counts `packs/<name>.json` addresses in screen code against
  `handover/packages/SD-pack-fetches.txt` (20 in 17 files). Both were seen red with a site added.

## A game pack replaces data views wherever it lands

CI found the first real silent redefinition: the front page's "Add the
Traveller pack" on the Kestrel campaign. Both packs define the data views
`observe/views/long-range` and `observe/views/scanned`, differently, and
Traveller won without saying so. Traveller cannot name `kestrel.player-data`
in `replaces`, because it must load on any campaign. So a `replaces` entry
for a data thing may now leave `pack` and `range` out. The entry then means
"this thing, in whichever lower pack has it, if any". Flows and boxes still
name their pack. Traveller's pack now names those two views. The gate is
`sse-pack` keys_tests `traveller_over_the_kestrel_campaign_has_no_silent_redefinition`,
which was seen red without the two lines. The two lines move the Traveller
pack's content hash, so `tests/golden/traveller-codes.json` was re-blessed. Only
its `pack` line moved; every code is unchanged.

## Goldens

No core golden moved and no answer moved. One area line: the `flying` area loaded a one-number nav pack because nav had no
floor; that pack is now refused (a block is whole), so the area loads base-physics alone and its `stack_loaded` and
`universe_opened` lines carry the new stack hash. Its answers are byte for byte the same. The physics hash moved for every
stack (it now covers the floor); it is masked in the goldens.

Test packs that replaced by id silently now say so: `pace_tests` (a process) and `tags_tests` (a view), in the tests only.

## Ship parts on the door

After SS1 (PR 1030) merged, ship parts moved onto the door, as agreed with that thread.
`sse_nav::build::ShipParts` has `impl Settings` (KEY `palette`), and the kernel reads it with
`sse_physics::read::<ShipParts>()`. The `ship_parts` field and `ship_sums::parts_in` are gone. In the key table,
`palette` has the floor base-parts and `ship_design` has the floor base-ships. After SS2 (PR 1057), `station_design` (floor base-ships)
and `tech` (floor base-tech, for the station spin and strength limits) joined; `station_sums` reads the same door. `tests/ui/stations.e2e.mjs` now waits for the plans' shape to arrive (it read the
attribute before the station sums answered, and failed one run in three locally). A part, a held part file
(`builds.parts`) or ship rules that do not read now refuse their pack by name. Before this they dropped out of
the palette unseen. The gate is the kernel test `a_pack_s_ship_rules_reach_the_ship_sums_and_a_bad_part_is_refused`,
which was seen red without the check. A freshly bundled Sol today still loads.

## Pack contract sse.pack/2 (PC1)

Done before the key table freezes, so packs break once. The full rules are in `design/SSE4-pack-contract.md`.
- `format: "sse.pack/2"` is the contract version. `kernel_range` is an optional label. Unknown manifest fields are refused, so nothing escapes the content hash.
- Ids are dot segments of `[a-z0-9-]`, at least two. `sse.` is official, `campaign.` and `local.` are reserved (the campaign GM pack is `local.c-<uuid>`). A non-`sse` pack names new entries under its own first segment.
- Fingerprint `id@version#<hex>`: `PackManifest::fingerprint`, kernel op `pack_fingerprint` (given packs, or the loaded stack).
- Keys renamed: `sol` and the starter systems into `systems` (by id), `rules` to `tag_rules`, `credit` to `credits`, `waiting` to `proposed_craft`; base-names' notice moved into `about`.
- Traveller: LICENCE.md covers pack.json and the build script's tables; `OGL-1.0a.txt` holds the licence and Section 15.
- Goldens: only stack and pack hashes move (the format string and renamed keys are in every manifest).

## How to read settings through the door

1. Give the key a row in `pack-contents.json` `keys` (sorted), with its floor if a built-in pack supplies it.
2. `impl sse_physics::Settings for YourSettings { const KEY = "..."; fn from_stack(stack) { YourSettings::from_packs(stack) } }`.
3. Read it with `sse_physics::read::<YourSettings>()`; never parse the built-in pack in shipped code.
4. Add a line to `READS` in `crates/sse-kernel/src/settings_door.rs` with every key its loader reads.
5. `python3 scripts/audit-side-doors.py --shrink` to take the converted sites off the ledger.

## Left (SD4 to SD6)

- SD4: light and fog (`LightTable::base()`, 14 sites), cosmology and cosmos, life (`life.rs` still hands `base_life_pack()`
  to the life op), small bodies (its own fall-back), the Sol data. Same recipe.
- SD5: `session.settings(keys)` is there (op `settings_in_force`, BM1, 26 Dec 2026; the base maker uses it); still the 20 screen fetches; station shapes (`station_shapes`). Then the
  second download of the built-in packs goes.
- SD6: the 56 Rust `Default` settings and the crate data files move into their floor packs, by area.
- The load dialog does not yet offer "load without this pack" as a button: the refusal names the pack and says to load
  the stack without it.
- `load_observe`'s 13 hand loops still read the loaded packs, not the settings stack; none of their keys has a floor, so
  nothing reads differently. They move when SD5 gives the screens the same door.
