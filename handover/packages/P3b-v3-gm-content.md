# P3b: a V3 campaign arrives whole (GM content, several files, TG6)

Thread "Make the V3 importer carry GM content", 7 Dec 2026, on Alex's "yes to your recs" (lock-in review 3.10).
Where each kind lands and the gaps: `docs/v3-import-mapping.md`.

## What changed

- **Keys** (`crates/sse-import-v3/src/keys.rs`, agreed with the collapse engine as RA): `sys:@<slug>`, `star:@`,
  `body:@`, `craft:@`, `bary:@` from the V3 id (a-z0-9-, at most 48, hash tail when cut, `-2` on a clash); Traveller
  systems `sys:@<sector>-<hex>`. No key depends on list order. V3 id kept as `import.v3.id`, the file's SHA-256 as
  `import.v3.source`.
- **Names** are the typed `name` fact, not `v3.name`; UI readers (`make.ts`) and the surface label read `name` first.
- **Text**: public descriptions and notes are chronicle facts `description`, `description.notes` (registered with the
  fact name registry); GM notes, hidden descriptions and "V3 override: ..." are record notes, audience GM. The record is
  stripped from every published or downloaded campaign, so public text must not live there.
- **Tags (TG6)**: V3's `tagOrigin` replayed from data (`v3-tags.json`): physics, runtime and inherited tags are not
  imported (SSE4 derives them), world `resource/` rule tags dropped, GM tags and rule hooks kept as labels, a hand-set
  physics tag becomes a GM note, secret tags GM only on that field, anonymous tags GM only and counted.
- **Pins**: V3 `overrides` become `held.<registered name>` (SI) with `.reason`, `.secret`, `.by = import`.
- **Estimated figures** (V3 filled from the class band) are left free, not held as authored.
- **Kernel adopt**: passes the campaign's taken system keys in; refuses the same file twice (`already_imported`); a
  later file never overwrites the universe's own facts; then writes the record: notes, routes as links (kind
  `route`), tag declarations under V3's labels, and hidden things GM only through `set_known` (skipped, and said so in
  the response, when the stack has no data views). The response's new `record` field gives the counts.
- **Report** `sse.v3-import-report/2`: `source`, `campaign` (V3 title and about, for the identity/saves threads),
  `systems_keyed`, `carried`, `not_carried`, `tags`.
- Classified: `orbitalStability`, `orbitalStabilityDetails` derived; Testion's `__target` dropped.

## Tests

- `crates/sse-import-v3/tests/shipped_saves.rs`: one test per content kind over V3's 14 shipped saves. The saves are
  not in this repo (Alex 7 Dec: no saves kept in the engine); the test reads `SSE_V3_SAVES`, else a sibling
  `../star-system-generator/static`, and passes without running when neither is there. 12 pass locally.
- `crates/sse-kernel/src/adopt_v3_record_tests.rs`: notes land with their audience, public text is a fact, the same
  file twice is refused, a second file with the same V3 id takes `-2`.
- Addresses updated in kernel, UI and e2e tests (`sys:@1` became `sys:@sn-sol`, and so on).

## Goldens

- Core `tests/golden/contract.jsonl`: one line, the `import_v3` preview (new keys, typed names, record, report /2).
  Merged in the core golden queue.
- Areas `grand-zoom`, `place-chain`: request addresses and the re-blessed lines.

## Open (owners in the mapping's gap table)

Ship design records (agreed shape, waits on that PR), surface places and GM points of interest, craft between systems,
campaign calendars, the GM's own pack, seat plan, credits in the file, anonymous disclosure. The 14 examples as V4
campaigns on Explorers (prepared for Alex to publish). Fact renames the registry carries (`body.obliquity`,
`hydrosphere.water_mass`, `map.position`, `orbit.retrograde`, `orbit.frame`, `orbit.epoch`). The app still bundles a
V3 sample (`packages/shell/src/documents/sample-sol.v3.json`, "Try a sample save"): replace with the Explorers examples.
