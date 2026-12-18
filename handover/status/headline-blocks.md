# Headline physics as editable blocks (BE6)

Owner thread: "Move headline physics into editable blocks" (from 8 Dec 2026). Design: `handover/design/SSE4-block-editing-design.md`
sections 9.1, 9.3 and 12 (accepted by Alex 8 Dec 2026, question 8). Sites with file and line: project file
`sse4/audits/block-editing-reads/hard-coded-physics.md` section 6.

Rule for each: one block is the only writing; compiled code asks it through `sse_physics` (never a copy, never an
inverted second writing: ask it backwards with `sse_physics::warmth::rising_to` / `falling_to`); a stack-edit test
through `try_changes` shows an edit reaching real worlds and withdrawing it returning them bit for bit, seen red.
Each package that moves `tests/golden/contract.jsonl` takes one slot in the coordinator's core golden queue.

| Package | Relation | State |
|---|---|---|
| BE6a | A world's temperature (`sse.climate.equilibrium_temperature`; own heat on top through `sse.light.effective_temperature`) | Built, `handover/packages/BE6a-world-temperature.md`; PR open, core slot asked |
| BE6b | Greenhouse (flat 30 K `greenhouse_k`; `sse.climate.grey_surface_temperature`; inverted copy in `sse-codes/src/plan.rs`) | Built in RB3b (`packages/RB3b-competing-laws.md`): grey law from the air's optical depth |
| BE6c | Scale height (two blocks, one law; five Rust writings) | Built (RB3a sky and activity, RB3b climate) |
| BE6d | Star luminosity from mass (three laws: Hurley and Tout fits, `luminosity_solar`, Duric) | Built in RB3b: Hurley and Tout everywhere |
| BE6e | Planet radius from mass (Zeng in formation and inverted in world codes) | Built in RB3b: one Zeng block with water |
| BE6f | Tides (surface's own locking time and Peale-Cassen heating) | Built in RB3b: per-world moment and k2/Q |
| BE6g | Escape and envelope loss (formation's energy-limited loss; four escape writings) | Built (RB3a escape speed, RB3b envelope loss block) |
| BE6h | Roche lobe, Hill radius (four and two more writings) | Built in RB3a |
| BE6i | Albedo and habitable zone (settings today; check they stay one setting each) | next |
| BE4 part | Kernel keeps that outlive a stack load (formation runs, solved flights, cosmos tables) | next; BE6a's tests show Sol and a grown system withdraw bit for bit |
