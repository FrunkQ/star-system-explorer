# Status: Transient flashes and galaxy events (track TF)

Owner thread: "Flash supernovae on large maps" (opened 29 Nov 2026). Rulings: `handover/decisions/0020-rulings-during-the-build/2026-11-29-transient-flashes.md` (Alex 29 Nov 12:26 UTC, "Yes to all"; question 10 the coordinator's). Fudges: `docs/fudges/0775-transients-track-tf/`.

Files: `crates/sse-cosmos/src/events.rs` (shared with the galaxy track's G6 owner rules: same keyed draws, new kinds of draw named here), the kernel op for the region read (TF2), and later the shared flash layer in the renderer and the HUD lines.

Only the owner thread edits this file. One row per package; logs in `handover/packages/`.

| Package | State | Log |
|---|---|---|
| TF1 burst jets and the cone rule | built 29 Nov: every long gamma-ray burst drawn (the envelope's lethal rate over the beaming fraction), each with a jet axis from its own key (isotropic); a site is hit only inside one of its two jets (`GalaxyEvent::aimed_at`, half-angle 5 degrees, fudge TF-jet-angle); hit rate equals the envelope's lethal rate (test goes red without the cone: 15,510 hits against 61 expected). Site histories' burst hits change (galaxy-events crate golden re-blessed: 3 to 2 in its window) | packages/TF1.md |
| TF2 nested supernova draw and the region read | next: one keyed count per galaxy per long span, split in turn between halves of space and time by the rate, so a map's short window and a site's long window read the same events in a few thousand nodes (whole-galaxy cell listing measured at 17 to 37 s a bin natively, too slow); site histories' supernova and kilonova lists change, not their rates (coordinator 29 Nov 12:32); op for events in a region and window with each burst's charted worlds in its cone | |
| TF3 a stream for each other galaxy | after TF2 | |
| TF4 shared flash layer, HUD labels, key and count | held: after the variable star (XO19) and mass transfer (BX2 part 2 to BX4) work lands (Alex 29 Nov 12:26) | |
| TF5 classical novae, Cepheids, recurrent novae | after TF4, XO19 and BX4 | |
