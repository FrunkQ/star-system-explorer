# KR1: quick wins (first part)

Track KR (kept results), from the speed plan of 2 Dec 2026. The first batch is presentation and session only (no kernel change, golden hashes unchanged); the second and third touch the kernel, see their sections.

## What it does
- **System reads kept per state.** `Session.resolvedSystem` keeps its answers (six, oldest dropped) under the system, date and branch. A kept answer is handed back only while the session's write era (bumped by every request that is not a read, and by every applied intent) and the kernel's own state hash both match. Refusals are not kept. Measured before: Play on Sol asked for the whole system 72 times in 15 s (518 MB of replies) because the shell's effect re-reads it on every clock tick; those asks are now answered from the keep.
- **The phone photograph.** `photograph()` takes the live globe runtime's prepared surface (`GlobeRun.preparedFor`) instead of working the world out again: colours, heights and covers are shared, and only the shading normals are re-tilted when the still's relief differs (`surface.ts` `relief`, which equals a fresh `prepare`). The still's side follows the device's measured speed (`stillSide`: 1024 px where the probe's fill plus march is 24 ms or less at one megapixel, smaller on a slower device, never under 512). On the Moto G4 emulation (CPU 4x, SwiftShader) the photograph went from 9.5 to 14.8 s (made in 8.6 to 9.4 s) to 3.9 to 10.5 s (made in 3.5 to 5.9 s). Its 25 s bound is unchanged. Encoding, keeping and the postcard after the frame take under 1 s. A press of Take a postcard before the world's ground has arrived now waits for it (up to a minute, saying so on the button) instead of doing nothing while the button looked ready.

## Files
- `packages/ui-contract/src/session.ts`: `SYSTEMS_KEEP`, `READ_ONLY_OPS`, the write era, the keep in `resolvedSystem`, `systemsKept`.
- `packages/renderer/src/surface.ts`: `relief`; `Prepared` records its colour and relief.
- `packages/renderer/src/runtime.ts`: `GlobeRun.preparedFor`.
- `packages/renderer/src/photograph.ts`: `PhotoOptions.prepared`, `stillSide`.
- `packages/views/body/src/Body.svelte`: the photograph uses both.

## Checks
- `packages/ui-contract/test/system-keep.test.ts`: the same answer and no kernel read while nothing changes; a dated read is its own entry; an edit and a move of the campaign's now each cause a fresh read. Red with the keep switched off.
- `packages/ui-contract/test/picture-queue.test.ts`: now asks dated system reads, so they still reach the kernel and are seen to go ahead of the ground.
- `packages/renderer/test/surface.test.ts`: `relief` equals a fresh `prepare` and shares the colours; `stillSide` by measured speed.
- `tests/ui/render.e2e.mjs`: a photograph is as wide as its caption says, 512 to 1024 px (was a fixed 1024).

## Second batch (2 Dec 2026)
- **Ground read packed.** The session asks for a world's ground with `packed: true` (KR5's kernel side) and unpacks it with `unpackTile`: the same numbers, smaller replies (`packages/ui-contract/test/packed-ground.test.ts` checks the tiles against a plain read and that the replies are smaller).
- **64 climates kept, not 8.** `CLIMATES_KEPT` in `crates/sse-kernel/src/lib.rs`. The key holds the world's whole conditions and date, so keeping more changes no answer; 8 was fewer than the Solar System's 42 worlds. No golden moved.
- **The live globe holds still while a postcard is drawn** (`GlobeRun.hold`). On the Moto G4 emulation the postcard refined 8 to 9 frames in its budget instead of 3.
- **A relief-only recipe change re-tilts the kept surface** instead of working the whole world out again on the page (`runtime.ts`, `relief`). The render check's phone postcard went from 16 to 17 s to 13.3 s on the cloud machine. About 7 s of that wall time is still the page busy before the press is handled; left there under Alex's low-hanging-fruit steer.
- Left out at the time: building the Orbit atlas at its rounded date, which changes answers. Done in the third batch below on Alex's word.

## Third batch (3 Dec 2026): dates snapped to the thousand years
Alex 3 Dec 2026 chose reuse ("Reuse", answering the grain question: snap to rounded dates, reference numbers re-recorded on purpose).
- **The Orbit atlas is built at its key's date.** `sse_surface::detail::orbit_epoch_gyr` snaps the date to the nearest thousand years; `orbit_atlas_with` builds at it and `orbit_key` keys by it. Before, the key rounded but the build did not, so whichever screen asked first decided the ground every later asker got (the new test showed the tiles really did differ by a few centuries' ask). Nothing an Orbit atlas holds moves within a thousand years; day and season still read the exact date.
- **The weather's land and climate read at the same date.** `Kernel::body_conditions` takes the snapped epoch, so its land keep and the climate keep hit across nearby dates.
- **The climate keep's key carries the snapped date.** `sse_climate::climate::key` labels the epoch in whole thousand years. A climate is worked out from its conditions alone (also in the key, hashed), so this changes no number, only lets a re-read a day or a century later reuse it.
- Checks: `detail_tests::orbit_atlases_build_at_their_keys_date` and `sse-climate tests::nearby_dates_share_a_climate_key`, both seen red with the fix removed.
- Golden effect: `tests/golden/contract.jsonl` (4 lines), `tests/golden/areas/climate.jsonl` (1) and `tests/golden/surface-cover.json` (4). Only the climate key's date label changed (for example `orbit|4500|` to `orbit|4500000kyr|`), and with it the two layer-record hashes that carry that key; no number and no tile moved. Re-blessed on purpose for this snapping.

## The phone's quality-badge press (4 Dec 2026)
The render check's press on the quality badge, on the throttled Moto G4 right after the canvas tier, timed out at 30 s on three unrelated PRs (968, 971, 974). Locally it took 17 to 22 s (about 10 s on main of 2 Dec).
- **Cause:** `Body.svelte` kept its surface in a deep `$state`. Setting it again when the world's air landed after its ground wrapped every tile in a new proxy, so the globe was handed the same tiles as new objects: the runtime prepared the whole surface again and the facts count read every sample through a proxy, 5 to 6 s of the phone's main thread right where the press landed. The surface is now `$state.raw` (as `BodyPicture.svelte` already kept it), and the globe keeps its array while its six tiles are the same.
- **Also:** the background builder (PR 965) asked `loadSurface` without the world's year, so on a campaign date a seasonal world's ground was read twice under two season keys. The year is now a required argument of `loadGround` and `loadSurface`, and every caller passes `yearOf` (`tests/ui/warm-worlds.test.ts`, seen red with the builder's year left out).
- After: the press took 0.5 to 11 s over six local runs. No limit or check was loosened.
