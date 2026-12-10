# R0: the one collapse engine, and stars on it

Thread "Build the one collapse engine", 6 Dec 2026. Plan: `handover/audits/one-collapse-logic-2026-12-06.md`.
Interface: `handover/design/SSE4-one-engine-interface.md`.

## What changed

- `sse-resolve` gains `thing.rs` (the one record, `keep_event`, `release_event`, `kept`, `kept_of`),
  `level.rs` (level rows, format `sse.levels/1`, checked at load) and `harness.rs` (closure, order of
  looking, two ends). Seven tests in `thing_tests.rs`, each with its red case inside it (one unit short,
  a leaking maker, a flow with one end, five bad rows).
- `packs/base-cosmos/levels.json`: the star level row (stock `expected`, tolerance 0.08 from CC1's measured
  0.92 to 0.97, closed later by CC6). Listed in `sse-builtin/files.txt`.
- Kernel `levels.rs`: the plug-in register (`cosmos.stars.tree`, `cosmos.stars.orbit`, `cosmos.stars.life`),
  the loaded rows, the star's record as a Thing. `promote_star` keeps a star by `look` through the engine;
  the slot pin of `set_star_slot` is a Thing with `how` pinned, kept by `pin`. Event kind `star.pin` is gone:
  every keep is `thing.keep`.
- New op `keep_thing {address, reason}` (stars only in R0; any other address answers `no_level`).

## Answers

The same stars and descriptions as before. The stored facts gain `thing.level`, `thing.how`,
`thing.key_version`, `thing.kept_by`, and the event kind changes, so event ids and state hashes after a
promotion or slot pin move: a core golden change, on purpose.

## Checks

- `levels_tests` (kernel, 5 tests) run against the code with the old `promote_star` storage restored:
  three went red (`a_look_keeps...`, `keep_thing_adds...`, `kept_stars_do_not_depend...`), green after.
- The order-of-looking test keeps four stars forwards and backwards on fresh kernels and compares records
  (names fixed on promotion included).

## Not done in R0

`StarSystem.pinned` stays (R7). The star's life line is in its description, not yet in `life.*` (R1).
Mass closure of ring to stars stays at CC1's figures (CC6).
