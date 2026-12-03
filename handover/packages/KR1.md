# KR1: quick wins (first part)

Track KR (kept results), from the speed plan of 2 Dec 2026. Presentation and session only: no kernel change, golden hashes unchanged.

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
- Left out: building the Orbit atlas at its rounded date. It changes answers (the grain question put to Alex), so it waits for his answer.
