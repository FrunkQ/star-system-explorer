# HC1: the joins real craft need

Thread "Build historic spacecraft in 3D", 29 Nov 2026. Agreed with the builder thread (it asked that `buildTotals`, the mass sources and `ship-walls.ts` stay untouched, and that `freePoints` offer the new places).

## What changed
- `sse.build/1` parts may sit at `place: "port"`, at a named `point` of the carrier (`port1`...) or the first one free. The part stands out along the port's facing, its stern at the port. A wing or dish at a port reaches out along the facing.
- `across: true` at a port lays the part across the port instead of standing it out, centred and resting on it (the ISS truss on its saddle over Destiny); it runs along the carrier's across axis, or its up when the port faces across.
- `flip: true` turns a part end for end: nose to nose in front (a CSM and its lander), nose first into a port.
- A placed part carries its centre `c` and axes `m` (columns: along, across, up) when it is turned; parts clipped to it follow its axes, at its front, behind it, in its bay, on its hull and at its ports. A build with no turned part lays out exactly as before (no `c`, no `m`; same numbers), so every existing build and test is unchanged.
- Ports face along the build's axes, so a turned body lies along x, y or z. A body on y or z is a `Piece` with `axis`, `a0`, `a1`: the plans draw it at its length in the view that sees it side on and as its round end in the other; `shipMesh` draws it as the same frustum turned. A turned panel keeps its root and reach whichever of them lies along x.
- `PartShape.sides`: a lathe drawn with that many flat sides (octagonal and hexagonal probe buses). `PartKind` gains `wing` (listed under Structure), a panel with `taper` (tip chord share) and `sweep_m` (how far back the tip's leading edge sits); drawn as a slab twice its radius thick.
- `freePoints` knows which end a part was joined by (its nose when flipped), and offers each free side port (by the part's frame) and "Nose to nose" at a crew part's free front; the builder passes `point` and `flip` through when a part is dropped there.
- Lettering goes only on a part that runs along x.

## Checks
- `packages/renderer/test/ship-build-ports.test.ts` (9 tests): a module at a port, a truss across with a habitat in front of it, a wing on the turned truss's hull, first free port, a truss across a port with an array reaching aft from it, a missing port named, nose to nose with the free end offered on the far side (seen red before the joined-end fix), free ports by frame, plans and mesh bounds of a body across, builder shapes turned, eight sides, a tapered swept wing, and a plain build unchanged. Absolute positions, not ratios.
- Existing renderer and ui-contract builder tests pass unchanged; svelte-check clean. Tests that need the kernel's WASM were not run locally (no build in this container); CI runs them.

## Not done
- Masses for wings: a wing shows "needs part masses" until a mass row exists (builder thread).
- Not seen in the browser yet: the first visual check comes with HC2's ISS, where turned modules matter.
