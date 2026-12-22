# Physics debt: laws written in Rust into blocks (track RB)

Owner thread: "Move hard-coded physics into editable blocks" (Opus, from 15 Dec 2026). Design and sweep
`handover/design/SSE4-physics-debt-and-repeat-blocks.md`, accepted by Alex 15 Dec 2026 23:18 UTC ("Yes to all five recs").

| Package | What | State |
|---|---|---|
| RB0 | `scripts/audit-rust-laws.py` and `packages/rust-laws.txt` (1,073 laws, may only shrink; check.sh and CI); held laws `sse_physics::law` | built (`packages/RB0-RB1-repeat-box.md`) |
| RB1 | The repeat box `sse_physics::repeat` (key `repeats`): each, whole, carried, neighbours, gather, seed; cells, march, settle | built (same log) |
| RB2 | Climate: sea temperature field, rain downwind, gyre and overturning bookkeeping, Charnock, ice edge, shelf swing (22 blocks, no answer moved; ledger 1,083 to 1,074) | merged PR 1225 (`packages/RB2-climate-laws.md`) |
| RB2b | Climate's cold laws: storm strengths, giant jets, saltation, the day's ground, heat capacity (28 blocks, no answer moved; ledger 1,074 to 1,054) | merged PR 1230 (`packages/RB2b-climate-cold-laws.md`) |
| RB2c | Climate's per-step band laws (`wind.rs` pattern and drag balance, circulation pattern, `ebm.rs` insolation, moisture, coupling) if cold enough; per-place water stays code | parked: per-step laws are Alex's call (his yes covered cold laws only) |
| RB3 | Headline relations BE6b to BE6i (greenhouse, scale height, star brightness, radius, tides, escape, Roche and Hill, habitable zone) | RB3a built (`packages/RB3a-same-law-headlines.md`): Roche lobe, Hill radius, escape speed, scale height where the Rust was the block's own law. RB3b built (`packages/RB3b-competing-laws.md`): tides, greenhouse, star brightness, radius (Alex's picks 17 Dec 22:40), envelope loss, climate scale height; moves the core golden |
| CB1 | Code blocks keep their working (locked; changed in a PR or a fork) | merged PR 1232 |
| CB2 | The climate's stages as code blocks, the world-climate flow held to the kernel, Orac's code-block requests | merged PR 1234 |
| CB3 | Side-by-side runner (Alex's pick, 17 Dec 15:09) | built (`packages/CB3-side-by-side.md`) |
| RB4 | The 76 ledgered block copies (`packages/block-copies.txt`) run their blocks; five more Rust blocks are formulas; a padlock and a described page for the blocks that stay Rust | merged, PR 1278 (`packages/RB4-block-copies.md`): copies 0, Rust laws 1,019 to 981 |
| RB7 | Climate stages usable in pack flows and the flow editor | built (`packages/RB7-climate-in-flows.md`) |
| RB5 | Slips since 7 Dec: rays, vents, streaks, solids, pair draws, giant vortices | after RB4 |
| RB6+ | Big engines area by area (formation, cosmos, surface, weather, flight's entry march), then TypeScript laws onto baked tables | later |

Standing rule for every builder: a new law is a formula block run through `sse_physics` (one call: `run`; in a loop:
`law` held once; over a map, a path or to a steady state: a repeat box). Plumbing (geometry, grids, noise, Kepler,
n-body, a solver's stepping) is marked `// plumbing: <why>`. The ledger refuses anything else.

## Editable blocks nothing uses yet

Counted at RB4: 16 formula blocks run in no shipped flow and nowhere in the kernel. Each is to be wired in or removed.
maxwell_response, stromgren_radius, balmer_alpha_power, shell_radius, remnant_radius, ice_shell_thickness,
hydrostatic_pressure, core_mass_fraction, core_radius, dynamo_density, standard_gibbs_at_temperature, reaction_gibbs,
weak_bend, melt.fraction, host_power_ceiling, oxidative_weathering.
