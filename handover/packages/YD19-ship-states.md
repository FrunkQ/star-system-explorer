# YD19: ship states

Track YD (Shipyard), design `handover/design/SSE4-parts-yard-design.md` sections 16 to 21 and question 30, accepted by
Alex 9 Dec 2026 (13B; 00:09 "yes... working x-wings... animate between states over a few seconds?"). This is the kernel
side. The states strip in the builder, and the picture moving between states on the picture clock, follow as renderer
work that reads these records.

## Format

- **Part `motion`** (`sse.part/1`, crates/sse-nav/src/part.rs) `{kind, axis, at?, poses}`. `kind` is one of hinge,
  slide or reel. `axis` is a direction. `at` is the pivot in the part's frame. `poses` holds 1 to 8 named settings:
  degrees for a hinge (at most 360), metres for a slide or a reel (0 to the size limit). Six shared cases are in
  `tests/formats/sse.part-1.json`.
- **Design `states`** (`sse.design/1`, crates/sse-nav/src/states.rs), at most 16, each with:
  - `{id, name, mounts, poses, spin?, to}`;
  - `mounts`: a part key mapped to `"joined"`, `"released"` or `{let_out_m}`;
  - `poses`: a part key mapped to one of its pose ids;
  - `spin`: `{rpm, axis?, radius_m?}`;
  - `to`: up to 16 timed changes `{state, s}`.
- **What a state may name.** A state names only parts with an `on` mount and poses that the part's motion has. A stated
  design (no build) may carry spin only. `keep_design` and `check_set` refuse the rest, naming the part, pose or state.

## Sums (crates/sse-kernel/src/ship_states.rs, read by `ship_sums` when a kept design has states)

- **The build in each state.** A released mount drops its whole subtree. Each state row gives the parts, released
  mounts, let-out mounts, poses, wet/dry mass, acceleration, exhaust and thrust. Each change in `to` carries `one_way`
  when it rejoins something that was released.
- **Spin.**
  - Felt gravity on each habitat deck comes from the new block `sse.ship.spin_gravity`, g = (2 pi n)^2 R.
  - The radius is the stated `radius_m`. Otherwise, for a design split by one let-out cable, it comes from the new
    block `sse.ship.spin_lever`, r = L M / (m + M), which places the shared centre of mass between the two sides'
    wet masses.
  - The comfort limit is base-tech's `limits.spin_rpm`.
- **Not in this package.** Stress and heat for each state come with YD15.

## Goldens

- **Core contract** (`tests/golden/contract.jsonl`): unchanged. The two new blocks and atom kinds (`ship.cable_length`,
  `ship.body_mass`) do not move it, so this PR needs no core golden lane slot.
- **Reach**: two new per-block files, `tests/golden/reach/G/sse.ship.spin_gravity.txt` and `sse.ship.spin_lever.txt`
  (both `cannot_follow`, like the other ship blocks). These are new blocks; nothing that already existed moved.
- **Area goldens**: unchanged. No existing ship's sums move, because only a design with `states` gets the new answer.

## Tests

- `ship_sums_tests` split-and-spin lab: stack, together, let out and spinning give 0.9081 g at the habitat. Dropping
  the stage is one way. Refusals: a missing part, a part that does not move, an unknown state.
- `ship_sums_tests` hinged wing: a radiator made into a two-pose wing (closed, open). An unknown pose is refused.

## Also here

Session `checkPart(part, year?)` and `checkSet(pack)` (packages/ui-contract session.ts), the Expanse pack's gap 3.
