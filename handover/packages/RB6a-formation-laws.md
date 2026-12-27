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

## Speed

Timed in the browser engine (the wasm kernel as shipped, wasm-opt and all, in Node), before (main fa73d79e) and after in turn on one machine, four rounds each; every answer the same bits. Middle times in milliseconds; the machine's own swing is about 15 per cent either way:

| What it makes | Before | After, first version | After, as merged |
|---|---|---|---|
| Star systems with their discs (`formation`) | 529 | 1,775 | 509 |
| Whole systems, all stages (`formation-pipeline`) | 597 | 1,755 | 563 |
| Classic Accrete systems (`formation-accrete-dole`) | 444 | 1,590 | 427 |
| Planet growth alone (`formation-growth`) | 16 | 73 | 25 |
| The violent years (`formation-upheaval`) | 1,535 | 1,415 | 1,497 |
| Belts and leftovers (`formation-leftovers`) | 1,440 | 1,493 | 1,560 |

Making a system takes the same time as before, within the swing. Growth alone is 9 ms slower, inside a whole system's 560. Three causes of the first version's slowness, none of them a change to an answer:

- **The formula runner** (`sse_formula::compiled`) carried an error text through every step. A step now hands on a plain number and marks a refusal, and the formula is walked once to word it. Letters and fixed numbers are read in place, and a step of fixed numbers (`2 / 7`) is worked out at load. About twice as fast for every formula block in the app.
- **A loop that moves one input** repeated every step of the block. `sse_physics::Law::fixed` fixes the others and works out once what depends on them alone (`fixed_inputs_give_the_same_bits` holds every base formula to it).
- **The disc's line search** asked for the temperature 80 times a line. It now closes in first and asks only where the answer is in doubt, about 20 times.

Time a law that runs in a loop in the wasm kernel: natively the slowdown showed as 5 to 40 per cent.

## Engines declare what starts them

`sse_physics::starts::ENGINES`: an engine's id, plain name, the start points it runs at (the flows' own closed list) and its stages in order. Formation's row is the first; weather and surface add theirs. A test in each engine's crate holding the row to what it runs comes with RB6c.

## A phone tap that did nothing (found by this PR's checks, 27 Dec 2026)

- "ui two", `phone-edit.e2e.mjs`: the Age the Sun walk's tap on Look ahead opened nothing. Seen here once in 16 runs on two busy cores. Not from the laws: the page moved under the finger.
- On a phone the row under the ruler was centred, so each thing that landed late slid Look ahead along it (189, 71, 67, then 25 px from the left). "As measured" lands with the orbits' answer, and when that fell between a tap's touch and its click the click went to the row.
- The row now starts from the left, and Look ahead stands before What if, which goes once the system is resolved. The test asks that Look ahead never moves; it is red on the old page every time.
