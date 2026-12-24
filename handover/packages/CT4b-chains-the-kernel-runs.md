# CT4b: the four chains that could only be looked at now drive the worlds

The last piece of the chain triggers design (section 8, CT4's second half). Magnetism, moon tides, the heat in young rock
and tank walls were flows on the screen while the kernel ran their blocks by hand. The kernel now runs the flow in force,
so a change to its blocks, its wires or its start reaches the worlds and ships.

| Flow | Starts | Who asks |
|---|---|---|
| `sse.base.body-magnetism` | when a world's facts are worked out, where its dynamo runs | `sse-surface/src/magnetism.rs`, for a rocky world's core (each step of its history, and now) and for a giant |
| `sse.base.moon-tides` | when a world's facts are worked out, where it has an orbit, a host and a size | `tidal_flux_for` |
| `sse.base.planetesimal-water` | when a world's makeup is asked for (new start point `makeup.asked`) | `composition.rs`, for a world formed here |
| `sse.base.ship-tank-wall` | when a ship's sums are worked out (new start point `ship.summed`) | `sse-nav` `sums::tank_wall` |

## What had to change in the flows

- **Magnetism** left out two factors the kernel applied by hand: how far the dynamo runs, and spin. They are in the flow now
  (`sse.dynamo.rossby`, and the new block `sse.dynamo.kept_field`), so the flow gives the number the world has. Version 0.2.0.
- **Planetesimal water** also publishes the heat (`planetesimal.al26_energy`), which is what the kernel uses. The share of
  water kept is still only published: no formation stage reads it yet. Version 0.2.0.
- The kernel's hidden conditions (a host, an orbit and a radius above zero; a dynamo that runs) are now the flows' own.

## Numbers that moved, on purpose

- A rocky world's field today is the flow run at today's state. It was a straight line between the two nearest steps of its
  history, so it moves in the late digits.
- A tidally locked world's dynamo turns with `sse.orbit.period`, which counts both masses; a second copy of the law that
  left out the world's own mass is gone. It matters only for a heavy moon.
- Al-26 in a formed world is its own star's share, not the Sun's: `composition.rs` waited for MP7, which landed long ago.

## A flow told not to start

Its values are not given. A field held back is unknown, not zero; a dynamo that does not run is zero. Tides give no heat, and
a tank gets no wall mass. The kernel's own runs are never listed a second time as "shown only" (`starts::drives_worlds`).

## Cost

One run of the magnetism flow takes about 4 µs, so a core history of 231 steps spends about 1 ms more of its 18 (native build).

## Checks

- `every_kernel_start_point_runs_the_flows_that_declare_it`: nine flows by name, each really run by its caller.
- `a_change_to_a_chain_the_kernel_runs_changes_the_worlds`: a field only for dynamos wider than 10,000 km leaves Jupiter's to
  the last bit and takes Earth's; tides stopped take Europa's heat; the wall chain stopped takes the tanks' walls.
- `a_formed_worlds_makeup_runs_the_aluminium_chain`: asked with the star's own share.
- An edit to `sse.magnetic.dynamo_field` or `sse.dynamo.kept_field` reaches Earth and Jupiter.
