# BE3 physics blocks from the stack, and new workings (ER3a, ER3c) (7 Dec 2026)

Ask: Alex, 7 Dec 2026 (see `BE1-block-editing-kernel.md`): a physicist's lookup table and added factor "should then
ripple through our entire system". The coordinator gave this thread BE3 on 7 Dec at 21:12 UTC, after BE1 (PR 1072)
merged. Design: `handover/design/SSE4-block-editing-design.md` sections 7.1 and 7.2, with the design thread's rulings of
7 Dec 22:00 UTC (one campaign pack; departs built in the kernel). Edits-reach design: ER3 in
`handover/status/edits-reach.md`.

## What changed

- **Formulas are pack data (ER3a).** The base pack carries its formula blocks inline, `provides.formulas`, as
  `sse.formulas/1` documents in `formulas::FAMILIES` order. `packs/base-physics/formulas/*.json` stay the files people
  edit; `pack.json` is generated from them and the test `base_physics_pack_is_current` holds the two together. The
  formulas are no longer compiled in as their own files (`sse-builtin/files.txt`). A pack in the stack may carry
  formulas too; an id that repeats a Rust block or another pack's block is refused.
- **The block library is built from the stack** (`Blocks::from_packs`, `sse-physics/src/blocks.rs`): Rust blocks plus
  every formula the stack's packs carry. When no pack carries formulas, the built-in pack's are the floor. Parsed
  formulas are cached by content hash. The library's hash (Rust ids, formula source hashes, new workings) is part of
  the physics hash, so a changed formula changes every result that read it.
- **New workings that keep the contract (ER3c).** A pack's `provides.blocks` entry may give a block a new working:
  `{"id": block, "working": {"box": id}, "replaces": {...}}`. The box must take the same inputs and give the same
  outputs, by name and dimension, as the block's contract; if not, the load is refused in words ("block X's new
  working Y breaks its contract: it gives no g [m s-2], which callers read"). The new working runs everywhere the
  kernel runs the block, through `physics::run`, not only in derive and explain. Removing the pack restores the
  shipped working bit for bit. Every block's contract is listed in `handover/packages/block-contracts.txt`
  (generated, `SSE_BLESS=1`; a test fails when it drifts).
- **Change sets: `fill`.** `{"fill": block, "with": {"box": id} | box document}` gives a block a new working in a set.
  try_changes checks every base flow against the new library, previews values, and says "Follows" for values that run
  through the block. A block a built-in Rust copy shadows says "Does not reach yet" with the reason (read from
  `block-copies.txt`).
- **Change sets: `departs` (design ruling 2).** Every check that moves comes back with a ready-made item
  `{"departs": {"flow", "test", "kind"}, "was", "now"}`. A departure applies only if the value under the whole set
  equals `now` within that test's own tolerance; otherwise the set is kept out with "the departure you agreed gave X;
  it now gives Y". The new expectation is written only in the built pack's copy of the flow; the base pack's test is
  untouched, and withdrawing the set restores it. A departure for a check that does not move is said and left out.
  Each one applied is on the pack's fudge list (what, stands in for, because). Only the kinds that have an item move.
- **One campaign pack (design ruling 1).** `campaign.physics` retires. Any pack id beginning `local.` is the campaign's
  own (`block_maker::is_campaign_pack`; the GM pack is `local.c-<uuid>`). try_changes takes the saved pack as
  `campaign` and returns it with the sets' physics built in; with none, it builds `local.campaign`. A physics entry
  the saved pack already holds that a set also writes is refused, naming both. The base physics the sets build on
  leaves out every `local.` pack.

## Tests

- `crates/sse-kernel/src/working_tests.rs`: gravity's new working (×1.1) is refused while the bulk flow's checks
  expect the shipped value, loads with departures, gives 1.1× through derive, changes the physics hash, and
  removing it restores both bit for bit. Contract breaks and a missing box refused in words. A doubled formula from
  the stack gives 2×; a formula whose own example no longer holds is refused.
- `crates/sse-kernel/src/block_maker_tests.rs`: a fill reaches every flow that runs the block; departures (ready
  items, partial confirm, all confirmed with fudges and a pack that loads at 10.802, wrong `now` refused, unmoved
  departure dropped, saved campaign pack joined and a clash refused).
- `crates/sse-physics/src/block_tests.rs`: the contracts table.
- Seen red: the departs test with the tolerance check removed, with the expectation not written, with the clash
  check removed, and with a confirmed move left in the checks.
- Golden: area `physics-creator` only. No core golden line moves: the library built from the shipped stack hashes
  the same blocks the compiled-in library did, so the physics hash of every shipped result is unchanged. A pack
  that changes a formula or a working changes the hash, as it should (working_tests).

## Next

- Saving sets into the campaign file and the editing screen (BE2) wait for Alex.
- `attach` and `set` items stay reserved. Flow edits still say "Does not reach yet" (`reach_of`): the kernel's own
  stages do not read pack flows; new workings do reach.
- Move the hand-written packs to `sse.pack/2` once PR 1083 lands.
