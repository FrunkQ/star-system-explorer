# LA5: craft that hang in the air, and launches from there

Alex, 1 Jan 2027: "venus (atmisphere is too thick to punch through - use balloons top get high)".

- **What a part says**: `gas_molar_g` makes it a gas bag (`gas_hotter_k`, `gas_over_pa` and `cloth_most_k` if it has them).
  Its volume is its shape's. Any part of any craft may say them, and the gas is whatever the part says, hot air too.
- **The sum** (`crates/sse-nav/src/balloon.rs` `held`): the block `sse.float.held_up` in the world's own air, for the height
  where the air a full bag pushes aside weighs what hangs there. Three answers: it floats, it is too heavy even at the
  ground, or the air that would hold it is hotter than its cloth stands.
- **On the Land screen**: `plan_descent` answers `held_up`, one line in plain words.
- **A launch from the air**: `plan_ascent` takes `aloft`, a height (`{height_m}`) or a craft with a gas bag (`{design}`).
- **The ready craft**: "Rocket under a gas bag" in the spaceflight parts pack (`scripts/spaceflight/balloons.py`), ours, never
  built. The bag and its line let go and are not flown (`stagedRocket`, `hung`).

| | Worked out | Real |
|---|---|---|
| Vega balloons on Venus (1985) | 54.9 km, 0.54 bar, 2.09 kg of helium | about 54 km, 0.54 bar, 2.1 kg (from memory) |
| The ready craft on Venus | 54 km, 0.52 bar, 26 C, 15.0 t with its gas; reaches orbit | |
| The same on Mars | the bag lifts 237 kg of 13.6 t, and it says so | |

Not counted: wind at that height (the rocket starts from rest over the ground), the sun warming the gas by day, and the gas
that leaks. The ready craft's figures are estimates and say so.

Left: the Take off screen from the float height, after PR 1582, and that block's words widened from "liquid" to "liquid or air".
High air changes with PR 1613: run these again then.
