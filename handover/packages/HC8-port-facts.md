# HC8: docking ports as construct facts, with where they are and which way they face

Thread "Build historic spacecraft in 3D", 29 Nov 2026. Alex asked "Are docking ports on constructs as an object?" (02:56); the coordinator approved the recommendation (02:58): a kept build writes each free port as a `port.<id>` fact with position and facing, and the ISS's ports come from its assembly on each date. Shape agreed with the builder thread ("Build the 3D ship builder from the mock-up"), told to the flight design thread ("Design ships flying between places").

## The facts
Each free docking port of a build is `port.<id>.*` on the construct, id = the placed part's key, a hyphen, and the point's id (`ida2-front`, `unity-port3`):
- `.place`: `front` or `behind` when it sits on the ship's own axis facing along it, otherwise `hull`
- `.size_m`, `.lines` (sorted), as before
- `.at_m`: [x, y, z] metres in the construct's own frame (x forward from its stern, y to starboard, z up)
- `.facing`: [x, y, z], unit, the way out of the port
- `.part`: the placed part it is on
- hull ports also `.station.along_m` and `.station.clock_deg`, which the compound pictures read

Joints that pass only power (truss ends), hull clip-on stations and bays are not docking ports and are not written.

## What changed
- `packages/renderer/src/ship-build.ts`: `portFacts(recipe, placed)`; `FreePoint` gains `facing` and `lines`. Fix: a part at a side port is joined by its stern (by its nose flipped), so its joined end is no longer offered as free (before, "Behind Columbus" was offered inside Harmony).
- Keeping a build (`views/manifest/Picture.svelte` `keepBuild`) sends the recipe and the port facts as one `set_values`; ports an earlier keep wrote (they carry `.part`) that the build no longer has are set to nothing. Ports set by hand or a template are left alone.
- `crates/sse-trigger/src/mount.rs`: documents the facts; `port_frame(row, id)` reads `at_m` and a unit `facing` (`Ok(None)` when not given, an error when written badly); a mount at a port written badly gets a note, never a refusal; a port whose facts are all nothing is no port.
- ISS parts (`scripts/spaceflight/build_iss_assembly.py`): closed ends are no longer ports (Columbus, Leonardo, Cupola, BEAM, Bishop, Quest's spacewalk hatch, the Kibo logistics module and exposed facility); Destiny has no nadir port; Prichal has its four side ports (five free in all).

## Checks
- `packages/renderer/test/ship-build-port-facts.test.ts`: today's ISS offers exactly IDA-2 (front, facing forward), IDA-3 (zenith), Harmony and Unity nadir, Poisk, Rassvet, Prichal's five and Zvezda's aft port, each facing out; Unity's four sides are free in Dec 1998; Pirs's port goes with Pirs in 2021; no taken port, joined end or truss joint is written. Red before the joined-end fix.
- `crates/sse-kernel/src/mount_tests.rs` `a_port_says_where_it_is_and_which_way_it_faces`: read back with the facing made unit; a malformed `at_m` is a note; a cleared port is gone (red with the clearing rule removed).
- `tests/golden/contract.jsonl` unchanged (contract test passes with no bless).

## Not done
- Nothing checks reach or attitude at a docking yet: that is the flight track's, from the two ships' attitudes.
- Visiting craft at the ISS ports (Soyuz, Progress, Dragon, Cygnus) on their dates.
