# ED17: the World screen shows the open what-if

Status: built 30 Dec 2026 (thread "Fix mass and size edits undoing themselves"; seen by the ocean currents thread).

## What was wrong

A what-if that changed a world's seas showed on the chart's card, but the World screen kept the campaign's seas until "Keep it". No read on that screen said which line it wanted, and only `resolved_system` and `body_result` could take a what-if in the kernel.

## What it does now

- Thirteen kernel reads take an optional `branch`, as `resolved_system` does: `survey_surface`, `weather`, `read_ground_character`, `read_living_cover`, `surface_frames`, `life_view`, `read_field`, `ring_structure`, `read_world_stack`, `survey_caves`, `plan_descent`, `plan_ascent`, `plan_hop`. They share one door, `Kernel::on_line`, which puts the what-if's line in the main line's place for that one read and puts it back.
- Views are handed the session through `onWhatIf` (`packages/ui-contract/src/whatif-line.ts`). While a what-if is open it adds the branch to every world read; writes go through untouched. A new world read is added to its table.
- Pictures are filed by the kernel's picture key, read on the same line, so a what-if's picture never stands in for the campaign's, and a world the what-if does not touch keeps its picture.
- The World screen's climate, map places, star's light, time lapse and heat books were kept by world alone, so a plain edit left them stale too. They now also go by the line and the edits on it.

## Not done

Megastructures (`built_forms`, `warm_to`, `star_engines`), dams (`read_dams`) and the ground works of bases read the campaign only: a what-if takes value edits, never things built.

## Checks

- `crates/sse-kernel/src/whatif_reads_tests.rs`: five reads on a what-if equal the same reads once kept; the campaign's answers and state hash do not move.
- `packages/ui-contract/test/whatif-line.test.ts`.
- `tests/ui/whatif-world.e2e.mjs` in CI; fails on the build before.

## Players never see a what-if (30 Dec 2026)

With the World screen's reads on the what-if, three things that leave the game master's machine would have carried it, and are now stopped:

- A landing flown on a what-if's world stays on the game master's screen (`ws.sendLanding` in App.svelte); players keep the last one of the campaign's world. A view sent before any such landing goes again with one once the what-if is closed.
- A postcard packed for sending, and a listing's pictures, are read from the campaign (`campaignOf`).
- No photograph of an instrument is kept for players while a what-if is open.

`tests/ui/whatif-world.e2e.mjs` lands on a what-if Mars at 3 AU with a player's screen on Mars: the player's "Outside" does not change. It fails with the first of these taken out. The players' screens run their own kernels on the campaign's main line, so no other read can reach a branch.
