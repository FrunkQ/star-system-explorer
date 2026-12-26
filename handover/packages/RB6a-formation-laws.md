# RB6a: formation's laws are blocks

From Alex's "yes to all" to the audit of 26 December 2026 (question 3: formation first). Formation wrote its physics in
Rust, where nobody can see or edit it: discs, growing planets, giant impacts, belts, a new world's first air, stars' lives.

## Done

81 formula blocks in `packs/base-physics`, each with words for every port, a source and an example, and the engine runs them:

- **Discs** (`sse.disc.`, 12), **growth** (`sse.growth.`, 11, with `sse.orbit.resonant_distance`).
- **Stars** (`sse.star.`, 10; `sse.remnant.`, 2; `sse.stability.triple_limit`): birth masses, dates, the giants' tip, helium
  stars, white dwarfs and neutron stars.
- **The violent phase** (`sse.upheaval.`, 22): who hits and who is thrown, what an impact leaves, moons, stirred belts,
  resonances broken, spins and tilts.
- **Leftovers** (`sse.leftovers.`, 8), **early life** (`sse.early.`, 5), **the classic 1970 recipe** (`sse.accrete.`, 9).

`crates/sse-formation/src/laws.rs` holds each stage's blocks once per physics in force, so an edited block reaches the next
system made. The Rust constants that were the laws' numbers are gone; the blocks' settings are the only copy, and the fudge
register's rows name them.

Tests: `sse-formation/src/rb6_tests.rs` (every stage holds its blocks; an edit reaches the disc and the belts).

## Goldens

No answer moves: `contract.jsonl` and every area golden are bit for bit the same, as each block keeps its Rust's order of
operations. Checked besides on 200 made systems and 40 of the solar patch, all stages, before and after. New files only: a
reach golden for each block.

## What stays Rust

- The air a young star's hard light strips (`early.rs::xuv_fluence`, `sse.atmosphere.envelope_loss`): it belongs to the air
  that ages (AG2).
- Books and draws, marked `// plumbing:`: momentum and energy kept through an impact or a near miss, an even draw turned
  into an angle, summing a size law, solving for a pair of orbits, reading a table.
- Condensation temperatures of the ices (`disc.rs`, `Group::condenses_below`) and the spreads belts' orbits are drawn with
  (`leftovers.rs`): data in tables, not laws. Not yet settings.
- `secular.rs` (18 lines owed to RB6): RB6b. Formation as a declared chain that says what starts it: RB6c.

Rust laws ledger: 923 to 866.

## Found, left for RB6d (each needs a choice or moves worlds)

- Two white dwarf radii: `sse.remnant.white_dwarf_radius` (Hurley 2000) and `sse-nebula`'s (Nauenberg 1972), 3 percent apart.
- `sse.star.contraction_time` is twice `sse.star.thermal_timescale` for the same star.
- Mutual Hill radii in growth, the violent phase, leftovers and pins are `sse.stability.hill_spacing` or
  `sse.orbit.hill_radius` but for rounding; so are escape and orbital speeds. Joining them moves last digits.
- `leftovers.rs::far_tail`: the sum's last term has its sign the wrong way round (Euler and Maclaurin's is plus). Belts with
  more than 1,000 bodies of the largest size move in about their eighth digit.
- A giant's radius is a flat 11.2 Earth radii in both `violent.rs` and `early.rs`.
