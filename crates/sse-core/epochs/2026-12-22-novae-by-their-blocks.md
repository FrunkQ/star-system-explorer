# Novae worked out by their blocks

The time between novae in an aged pair (`read_novae`, `age_pair`) comes from the block `sse.star.nova_ignition`
instead of a Rust copy of it. The block multiplies the radius to the fourth power in another order, so some times
between novae move in their last digit (1 part in 10^16; six numbers in one line of `tests/golden/areas/pairs.jsonl`).
No mass, orbit, date or event moves. Package log: `handover/packages/BX4.md`, "Off private Rust".
