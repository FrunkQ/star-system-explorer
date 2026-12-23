# RB8: copies that never named their block

Asked by Alex, 22 Dec 2026: "What are the unused blocks? Any idea why they exist? We forgotten something?", after RB4 had
said no hidden copy was left. RB4's checker only sees a copy that names its block, so that was wrong.

## The 16 blocks RB4 called unused

- **Nine were copied** and now run: `sse.nebula.stromgren_radius`, `balmer_alpha_power`, `shell_radius`,
  `remnant_radius`, `sse.chem.standard_gibbs_at_temperature`, `reaction_gibbs`, `sse.heat.ice_shell_thickness`,
  `sse.melt.fraction`, and `sse.gravity.weak_bend` (the far bend the black hole shader draws is sent with its bend table).
- **Two were forgotten** and are wired in. `sse.interior.core_mass_fraction`: a catalogued dry world of 1 to 8 Earths with
  no stated core gets it from its density (else 0.32, as before). `sse.tides.host_power_ceiling`: `host_ceiling_w` beside
  each moon's tidal heat, the most its host's spin can pay (Io about 1.2e14 W; none for a backward moon or a host in
  resonance lock).
- **Five were superseded** and are removed: `sse.tides.maxwell_response` (Andrade runs), `sse.interior.core_radius` and
  `hydrostatic_pressure` (the layered interior), `sse.magnetic.dynamo_density` (the density itself is the input),
  `sse.redox.oxidative_weathering` (`oxygen_after_weathering`).

## More copies found

Star temperature (`sse.star.effective_temperature`; an edit now reaches `describe_star`, off the reach ledger), standoff in
a host's field, ionopause, Shue flaring, induction and its skin depth, the ring current's refill time, volcanic gas mix,
the mantle's oxidation, scale height on entry, orbit periods in the survey and the places list, and the meeting speed of
small bodies.

## Code blocks that loop over a formula

`sse.melt.zone` and `sse.heat.active_geology_lifetime` stay locked Rust because they sum over depth or search over time.
The law inside is a formula block, and they used to carry a copy of it. `sse_atoms::loops` hands the loop the block in
force, settings and new working included. The lifetime block lost three settings that only fed its copy (2.0.0).

A loop may ask its block at every place in one go (`Atom::eval_many`, `sse_formula::many`): each step of the formula runs
down the whole list, the same bits as asking place by place, about five times faster (48 depths: 3.9 to 0.7 microseconds).
Without it a world's interior history took up to three times as long. Any future loop over a formula should use it. A formula
with a choice (`if`) or its own checks falls back to one place at a time. `max`, `min` and `clamp` no longer make a list each
time they run, in every block. The lifetime loop keeps its last answer, as the planet heat flow asks it the same thing at
every age. Timed against the kernel before (Node, three runs each): world interiors 15 to 40 per cent slower on a noisy
machine, everything else within the noise; the postcards walk 137 s against 141 s.

## The checker

`scripts/audit-block-copies.py --unnamed` suspects a function that has a block's name or its rare numbers and never runs
it. It runs in `check.sh` and on every pull request (Alex, 23 Dec: yes). Each suspect was read; the innocent are in `block-lookalikes.txt` with why. It fails on a new suspect and on a stale
line. Still not seen: an unnamed copy with a name of its own and no rare number, and maths in TypeScript or a shader.

## Goldens

- Star temperatures all move by 5.94e-7: the copy took the Sun as a typed 5,772 K, the block works from the sheet's
  luminosity and radius. That moves `contract.jsonl` (283 numbers, and the hashes that hold them), `areas/pairs`,
  `areas/remnants`, `areas/world-stack`, `formation*.json`, `traveller-codes.json`, `time*.json` (late dates, 4.9e-7).
- `areas/small-bodies.jsonl`: meeting speeds; one shattering 29.1 to 27.7 million years ago.
- `areas/kernel.jsonl`: one catalogued world's core pressure, 144.4 to 140.6 GPa, its core now from its density.
- `nebulae.json`: one last digit. `surface.json`: Enceladus's envelope hash (its shell runs the ice shell block).
