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
| RB8 | Copies that never named their block: 9 blocks and further copies run; 2 forgotten blocks wired in; 5 superseded blocks removed; `audit-block-copies.py --unnamed`, in check.sh and CI since 23 Dec (Alex's yes) | merged PR 1290 (`packages/RB8-unnamed-copies.md`) |
| RB5 | Slips since 7 Dec: rays, vents, streaks, solids, pair draws and orbits, giant vortices (23 blocks) | built (`packages/RB5-slipped-laws.md`): Rust laws 951 to 926 |
| RB0c | The laws check counts `// plumbing:` marks per file too (133 marks in 39 files on 26 Dec; Alex's yes 26 Dec) | built (`packages/RB0c-plumbing-counts.md`) |
| RB6a | Formation's laws: discs, growth, stars' lives, impacts, leftovers, early life, classic Accrete (81 blocks, no answer moved) | built (`packages/RB6a-formation-laws.md`): Rust laws 923 to 866 |
| RB6b, RB6c | Slow orbit changes (`secular.rs`, 7 formula and 7 code blocks), and formation as a declared chain of 12 code blocks, `sse.base.system-formation` | built (`packages/RB6b-formation-chain.md`): Rust laws 866 to 848, no answer moved |
| RB6d | Laws formation has twice (white dwarf radius, contraction time, Hill radii, speeds) and the size law's sign | after a choice; moves worlds |
| RB6w | The weather engine: 35 formula blocks, six locked code blocks, no unmarked law left of 106 | merged PR 1390 (`packages/RB6w-weather-laws.md`), no answer moved |
| RB6 surface | The surface engine: 73 formula blocks and 7 locked code blocks, copied exactly; its row in the engines table | built (`packages/RB6-surface-laws.md`) |
| RB6 surface, second part | Four laws that existed twice are one each, and bare ground's day is one block for bases, "Outside" and the ground (71 formula blocks); moves worlds | built 28 Dec 2026 (`packages/RB6-surface-laws.md`); no surface law left in Rust |
| RB6+ | The big engines, in the order below, then TypeScript laws onto baked tables | formation started 26 Dec (thread "Move formation physics into blocks") |

## The order for the laws that are left (Alex, 26 Dec 2026, "yes to all")

923 on 26 Dec. Reasons for the order are in the audit (project files `sse4/audits/what-we-missed-2026-12-26.md`, 1.5).

1. **Formation** (86). It also clears the 19 owed lines. RB6a took 57; RB6b takes the owed ones.
2. **Air and sea over time** (parts of `sse-time`, `sse-life`, `sse-climate`, and `sse-kernel/src/sea.rs`), moved as part of
   building air that ages (`status/air-ages.md`), so they are written once.
3. **The kernel crate's own** (75).
4. **Navigation** (62), the entry march as a repeat box.
5. **Weather** (106), giants first. Done, RB6w.
6. **Surface** (178).
7. **Cosmos** (146) last: the collapse engine is rewriting it, and moves laws as it touches each file.

An engine declares what starts it as its laws move (`status/chain-triggers.md`).

Standing rule for every builder: a new law is a formula block run through `sse_physics` (one call: `run`; in a loop:
`law` held once; over a map, a path or to a steady state: a repeat box). Plumbing (geometry, grids, noise, Kepler,
n-body, a solver's stepping) is marked `// plumbing: <why>`. The ledger refuses anything else.

Plumbing marks are counted per file in the same ledger (`path plumbing N`), and a count may only shrink. If a new
function is true plumbing, mark it, then write the file's ledger line by hand with the reason:
`path plumbing N grew YYYY-MM-DD: what it is`, and say so in the pull request. `--shrink` lowers counts and never raises
one. Every `// plumbing:` line outside tests counts, so do not use the words for a plain note inside a function.

## Every formula block is run

RB4 counted 16 formula blocks that ran nowhere and called them unused. That was wrong: 9 were copied in Rust that never
named them, which its checker could not see. RB8 made the engine run those 9, wired in 2 that had been forgotten
(`sse.interior.core_mass_fraction`, `sse.tides.host_power_ceiling`) and removed 5 that better blocks had replaced.
