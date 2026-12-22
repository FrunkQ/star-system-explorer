# The engine runs the physics blocks themselves

Seventy-six Rust copies of physics blocks are gone, and the engine runs the blocks: star pairs, star activity, dynamos,
a world's rock and ores, ground ice, space weathering, cosmic-ray shielding, radiation belts and air optics. Five more
laws moved from Rust into formulas (aurora latitude, how far a spinning field drags its gas, dynamo field, size from
mass, aluminium-26 heating). A block multiplies in another order than its copy did, so some numbers move in their last
digits: core histories, sunspot and prominence places, at most 2 parts in 10^13. No event, date, class or address
moves. Package log: `handover/packages/RB4-block-copies.md`.
