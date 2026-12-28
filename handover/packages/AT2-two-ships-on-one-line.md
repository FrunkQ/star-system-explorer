# AT2: two ships on one line, turning together

Thread "Attach and detach ships on screen", 27 Dec 2026. Follows AT1.

Alex, 27 Dec: "HM and Blip-A need to airlock to each pther (long tether) and spin together as a key HM sequence"; "extending teh tether
and rotating together. getting teh taumeaoba and the two ships departing. All under REAL physics."

## Built

- **Five blocks** in base-physics (`sse.ship.pair_inertia`, `turn_momentum`, `turn_rate`, `line_pull`, `line_strength`), each cited and
  editable. What is felt aboard uses the spin blocks that were there.
- **The sums** (`crates/sse-nav/src/pair.rs`). The two hang in a straight line through their doors and their shared centre of mass, and
  go round it. What is told is a length and a momentum, each brought in over a time; the rate follows, so letting out line slows the turn.
- **The word** is op `line_construct` on a held craft: `let_out_m`, `rpm`, `over_s`; `ends` (each craft's centre of mass, door and spread)
  and `made` with the first. The fact is `mount.line`. The mount is the ordinary one with a let-out length: there is no second tether.
  A weight the record keeps wins over the one in `ends`. A line that would part is said in `notes`, never refused.
- **Letting go** while turning sends each off at its own speed, still turning at the rate it had (`construct.heading` `turn`), and the
  momentum of the two together stays what it was.
- **Drawing** (`packages/renderer/src/pair.ts`, `space-stand.ts`). `ships_at` hands over how the pair hangs from now until nothing changes;
  the picture works out every moment between. On a clock too fast to follow the turn is drawn no faster than 60 a minute.
- **The card** (`LineRow.svelte`): Line out over so many minutes, Turns a minute over so many minutes, and what the line is made of, from
  the tech ladder's materials. It says the line out, the turn, what is felt aboard each and the share of its strength the line carries.
  The ends are measured from the two builds (`lineEnd`).

## Checks

`pair_tests.rs`, `line_tests.rs`, seven cases at the end of the `compound` contract area, `pair.test.ts` (the picture against those golden
answers), `attach-ships.e2e.mjs`. Golden: `areas/compound.jsonl` gains seven lines, and `own_port` shows in the `held` of two others.

## Not done, and known

- Fudge rows F-AT2-line-weight, F-AT2-line-stiff, F-AT2-turn-push, F-AT2-line-drawn.
- One line at a time on a carrier, and the carrier must itself be free.
- A carrier's weight counts all it holds, but where that weight is is read from its own build alone.
- The two ships do not shade each other across the line.
