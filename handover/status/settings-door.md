# Settings door (track SD)

Owner thread: "Build one settings door for packs" (Opus, from 6 Dec 2026). Proposal
`handover/design/SSE4-settings-door-proposal.md`, accepted by Alex 6 Dec 2026 ("Yes to all"); ruling row
`decisions/0020-rulings-during-the-build/2026-12-06-one-settings-door.md`. This is ER6 of "edits that reach everything".

| Package | What | State |
|---|---|---|
| SD1 | Key table, three rules, declared floor, typed reads, refusal of a bad block and of a silent by-id repeat | built (`packages/SD1-settings-door.md`) |
| SD2 | Weather through the door, parsed once per physics | built with SD1 |
| SD3 | Surface, climate, ground character, landforms (and nav, from SD4) | built with SD1 |
| PC1 | Pack contract `sse.pack/2`: one id grammar with `sse.`, `campaign.`, `local.` reserved, unknown fields refused, one fingerprint (`pack_fingerprint` op), key renames before the table freezes, Traveller licence and OGL text | built (`design/SSE4-pack-contract.md`) |
| SD4a | Cosmology: every galaxy setting, and nineteen named galaxy figures | built (`packages/SD4a-galaxy-figures.md`) |
| SD4 | Light, fog, cosmos (`patch_model`), life, small bodies, Sol data | next |
| SD5 | `session.settings(key)`; the 20 screen fetches (`packages/SD-pack-fetches.txt`); station shapes (ship parts are on the door since PR 1031) | after SD4 |
| SD6 | Rust defaults, crate data files and side files into their floor packs | rolling, by area |

Standing rule: shipped code reads settings with `sse_physics::read::<T>()` (recipe at the end of the SD1 log). Two ledgers
only shrink: `packages/ER-side-doors.txt` (`settings` and `built-in` kinds) and `packages/SD-pack-fetches.txt`.

Pack contract (PC1, Alex 7 Dec 2026 "yes to your recs"): this track owns the contract version (`format`) and the fingerprint
`id@version#<hex>`. The identity thread stamps the version, the saves thread places stamps in the campaign file, and the
store keeps a byte SHA-256 beside the app-reported fingerprint. Note: `design/SSE4-pack-contract.md`.
