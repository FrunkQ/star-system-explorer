# Settings door (track SD)

Owner thread: "Build one settings door for packs" (Opus, from 6 Dec 2026). Proposal
`handover/design/SSE4-settings-door-proposal.md`, accepted by Alex 6 Dec 2026 ("Yes to all"); ruling row
`decisions/0020-rulings-during-the-build/2026-12-06-one-settings-door.md`. This is ER6 of "edits that reach everything".

| Package | What | State |
|---|---|---|
| SD1 | Key table, three rules, declared floor, typed reads, refusal of a bad block and of a silent by-id repeat | built (`packages/SD1-settings-door.md`) |
| SD2 | Weather through the door, parsed once per physics | built with SD1 |
| SD3 | Surface, climate, ground character, landforms (and nav, from SD4) | built with SD1 |
| SD4 | Light, fog, cosmology, cosmos, life, small bodies, Sol data | next |
| SD5 | `session.settings(key)`; the 20 screen fetches (`packages/SD-pack-fetches.txt`); station shapes (ship parts are on the door since PR 1031) | after SD4 |
| SD6 | Rust defaults, crate data files and side files into their floor packs | rolling, by area |

Standing rule: shipped code reads settings with `sse_physics::read::<T>()` (recipe at the end of the SD1 log). Two ledgers
only shrink: `packages/ER-side-doors.txt` (`settings` and `built-in` kinds) and `packages/SD-pack-fetches.txt`.
