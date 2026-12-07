# LT1: one light system, first package

Thread "Build lamps for caves and thick air" (Opus, 6 Dec 2026). Design `handover/design/SSE4-one-light-design.md`;
status `handover/status/lights.md`. Built on GU1 (PR 999, the sky at the ground), whose shared air it reads.

## Alex's words (6 Dec 2026)

"User has a light. Ships may have BIGGER lights. Should work in thick atmospheres and caves in the same way. Also the
way to 'see the colour chart' I see normal light." / "Just lighting in general. Cities may be lit. People may place
lights on the cave or on the surface for many reasons. One system for all." / "A light would just be a minor PoI maybe
attached to a bigger one. Like lights on a ship. Work there has been done. So need to unify."

## What landed

- **The record.** `crates/sse-record/src/lights.rs`: `record.light` events, `set_light` and `lights_in` ops
  (`crates/sse-kernel/src/protocol.rs` on the op table, handlers in `ops/record.rs`), a light at `<parent>/light:<id>` with lumens, beam half-angle,
  colour temperature (absent white), spread, place (ground or frame) and aim; switching is a replacement, `withdraw`
  takes it away; numbers out of reach refused with the reason (`check`). Tests `lights_tests.rs`. Area golden
  `tests/golden/areas/lights.jsonl` (new area `lights`; core golden unmoved). Reach-gate ledger: `set_light` and
  `lights_in` are `quiet` (record only, read no physics), as `hold` and `set_tech` are. Both ops listed in base-time's
  campaign record process; that moves only the pack `manifest` line of `tests/golden/time.json` (run digest,
  events and chronicle head unchanged), re-blessed on purpose.
- **Light parts.** base-parts kind `light` (`scripts/build-base-parts.py`): floodlight 20,000 lm at 30°, searchlight
  200,000 lm at 3°, beacon 2,000 lm all round, and the carried `hand-lamp` 1,000 lm at 20° (not offered in the ship
  builder); each with its light per watt drawn (130 lm/W, authored, unverified). `ui-contract/src/parts.ts`
  `PartLight`, `carried`, a Lights group.
- **The physics, once.** `renderer/src/lights.ts`: intensity over the beam's solid angle, inverse square with a
  city's spread, extinction by the sky's own air (`airHere` from `AirShape`), single scattering of the beam toward the
  eye (equiangular march, Kulla and Fajardo 2012), the star's lux at the top of the air from its temperature (Planck
  against the CIE curve; the Sun comes out at about 93 lm/W), white as the screen's white. Tests
  `renderer/test/lights.test.ts` with absolute checks (Earth's 127 klx sunlight, a torch's lux at 2 m, a closed form
  for a line past a point lamp, e^(−βd) in thick air, nothing glowing in vacuum).
- **One drawing path.** `renderer/src/gpu-lights.ts`: the same sums as shader nodes (`lightOn`, `glowAlong`), taken
  by `gpu-surface.ts` for the ground, the sea's body, the baked ground (through its `lit` and `seen` hooks), the
  lander's hull and the sky dome. `SurfaceFrame.lights` and `lux_per_unit`; at most eight lamps lit, four glowing.
- **The ground view.** "My lamp" on the walk pad (and the L key) lights the ground from the walker's hand; the
  lander's floodlights and beacon light the ground when its Lamps are on (their faces now glow at the floodlight's
  lumens); "Set a lamp down" leaves a lamp in the campaign record, read back with `lights_in` and drawn with the rest.
  The eye settles on the lamp-lit ground when it outshines the sky (a grey card there reads mid grey).
  `tests/ui/surface.e2e.mjs` checks the lamp is drawn and the exposure falls.
- **Session.** `lightsIn`, `setLight` (`ui-contract/src/session.ts`), types in `ui-contract/src/placed-lights.ts`.

## Fudge rows

`docs/fudges/0260-light-rendering-and-sound-1-fudges/`: `lt1-beam-edge.md`, `lt1-lamps-no-shadow.md`,
`lt1-spread-light.md`, `lt1-carried-lamp.md`.

## Not yet

Lamps cast no shadows (LT2 with GU6); inside caves (LT2, after PR 1007); night-side and ship-view lights on the world
layer (LT3, after the world stage's step A); players' screens do not draw the GM's lamps yet (the ground relay carries
none; placed lamps already reach their record, as `set_light` is a shared write in `writes.ts`); the world stage
carries `GpuDraw.lights` (gpu.ts) for LT3; the light door's `Added` slot (LT4).
