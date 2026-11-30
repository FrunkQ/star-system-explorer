# Status: Transient flashes and galaxy events (track TF)

Owner thread: "Flash supernovae on large maps" (opened 29 Nov 2026). Rulings: `handover/decisions/0020-rulings-during-the-build/2026-11-29-transient-flashes.md` (Alex 29 Nov 12:26 UTC, "Yes to all"; question 10 the coordinator's). Fudges: `docs/fudges/0775-transients-track-tf/`.

Files: `crates/sse-cosmos/src/events.rs` (shared with the galaxy track's G6 owner rules: same keyed draws, new kinds of draw named here), the kernel op for the region read (TF2), and later the shared flash layer in the renderer and the HUD lines.

Only the owner thread edits this file. One row per package; logs in `handover/packages/`.

| Package | State | Log |
|---|---|---|
| TF1 burst jets and the cone rule | built 29 Nov: every long gamma-ray burst drawn (the envelope's lethal rate over the beaming fraction), each with a jet axis from its own key (isotropic); a site is hit only inside one of its two jets (`GalaxyEvent::aimed_at`, half-angle 5 degrees, fudge TF-jet-angle); hit rate equals the envelope's lethal rate (test goes red without the cone: 15,510 hits against 61 expected). Site histories' burst hits change (galaxy-events crate golden re-blessed: 3 to 2 in its window) | packages/TF1.md |
| TF2 nested supernova draw and the region read | built 29 Nov: one keyed count per galaxy per 100 Myr root, split by time and space, so maps and site histories read the same events (whole disc: 0.16 s first read, then about 0.1 s per 100,000 years; a 4.6 Gyr site history 0.73 s); op `read_galaxy_events` with each burst's charted worlds in its jets, counts only past `limit`; site histories' supernova lists changed (coordinator 29 Nov 12:32), area `transients` added | packages/TF2.md |
| TF3 a stream for each other galaxy | built 29 Nov: op `read_cell_events` gives one halo cell's galaxies' rates and events from each galaxy's own history (`sse-cosmos` galaxy_events.rs, the home galaxy's blocks one-zone), places in each galaxy's own frame, bursts toward home only inside their jets; home named and left to `read_galaxy_events`; first read of a cell about 0.24 s; fudge TF-outer-root-rate; area `transients` gains four cases | packages/TF3.md |
| TF4 shared flash layer, HUD labels, key and count | held: after the variable star (XO19) and mass transfer (BX2 part 2 to BX4) work lands (Alex 29 Nov 12:26); the binaries thread's `read_novae` (BX4, branch claude/bx4) gives spans (recurrence, peak) for a glow and outbursts for flashes | |
| TF5 classical novae, Cepheids, recurrent novae | after TF4, XO19 and BX4 | |
