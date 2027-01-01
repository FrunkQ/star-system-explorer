# TX2a: fault cliffs on icy worlds

1 January 2027. Thread "Build Miranda's giant cliffs", for the solar system highlights pack. Alex: "we're not cheating here, we're building the physics to visualize what we see", and "ensure we build physics chains that are editable for when these features appear, have their characteristics". First part of TX2 in the shrinking worlds design (A: a world changes size and its shell faults to fit).

## What it does

An ocean under ice swells as it freezes. The ground above has to stretch, and cold ice hardly stretches, so it breaks, and one side drops. How far it drops before a new fault is easier than the old one comes from the strength of the ice against the weight of the bent crust. Weak gravity means tall cliffs.

- **When.** `crates/sse-surface/src/faults.rs` walks an icy world's life: how fast its ocean freezes (`sse.fault.shell_growth`), how far that swells it (`ocean_swelling`), what the crust bears and what breaks it (`crust_strain`).
- **What they are like.** The stretch that broke the crust is the fact kind `fault.strain`. It starts the flow `sse.base.fault-cliffs`: how deep the ice snaps (`stiff_depth`), how tall one fault grows (`tallest_drop`), how steep it stands (`cliff_face`), how long and how many (`how_many`). Then how far apart (`cliff_spacing`) and how they soften (`worn_face`).
- **In the ground.** Each cliff is a landform of the kind `scarp`, the kind Mercury has, with the bend of its ground (`bend_km`) and its own date and cause. Shape: code block `sse.fault.cliff_profile`. Renewal and craters take old ones as they take any fossil landform.
- **Editable.** Strengths, the temperature ice snaps below, the fault's slope, friction and the length are settings on the blocks, with a range and where the number comes from.
- **Past heat.** New facts `interior.past_heat_flow`, `past_heat_start`, `past_heat_end` for a world that was once warmed by a tide that has since died. They feed the heat history that was already there (`tidal_history`), which nothing could set before. Miranda has them in `packs/base-sol`.

Nothing asks for a name or a class. A world with no water, no cold, or no change has none.

## Results, nothing tuned

| World | Worked out | Measured |
|---|---|---|
| Miranda, as the app has her | 25 cliffs, the tallest 10.0 km, faces at 50 degrees | Verona Rupes about 10 km in places (Beddingfield and Cartwright 2022); popular figures 5 to 20 km |
| Miranda with no past heat | none | |
| Charon | up to 4.4 km, crust stretched 1.1% in area | up to about 5 km, about 1% (Beyer et al. 2017) |
| Titania | up to 4.0 km | Messina Chasmata up to about 6 km |
| Pluto | up to 2.8 km | scarps of 1 to 2 km, troughs 3 to 4 km |
| Earth, Mars, the Moon, Callisto | none | |
| Europa, Ganymede | small ones, all erased by renewal | |
| Titan | squeezed, not stretched: none | |

Pluto, Titania and Charon were test bodies with their real mass, size and cold; they keep their cliffs in the app only if their water and heat there say so.

## Measured and generated

Measured: Miranda's mass, size and cold, the heat that once flowed beside Inverness Corona, the strength and friction of ice. Generated: every cliff's place, direction and share of the full drop. None stands where Verona Rupes stands. A height map of part of Miranda exists (Schenk and Moore 2020, doi:10.1098/rsta.2020.0102), one side only, with no licence stated, so it is not shipped.

## Mended on the way

A past tide's heat was spread over the whole span of history around it, because a span carries only its two ends. Spans now split where a past tide starts and stops, and the dates are read exactly. Only worlds with a past tide move: the test Ganymede (`tests/golden/surface.json`, `surface-impacts.json`), whose tide now starts at 1.5 thousand million years and not at 1.4915.

## Golden

The core contract (`tests/golden/contract.jsonl`) does not move. `tests/golden/areas/ground.jsonl`, one answer: Enceladus's two old cliffs bend the ground a little where one small scarp stands. New reach files for the ten blocks.

## Checks

`crates/sse-kernel/src/fault_cliffs_tests.rs`: the catalogued Miranda has cliffs of 5 to 20 km, and none once her past heat is set to nothing.

`crates/sse-surface/src/faults_tests.rs`: no cliffs where nothing cracks; Miranda's tallest between 5 and 20 km with faces of 40 to 60 degrees; the same cliffs under another name; Charon's stretch and height; the height against gravity; a GM's edit to the ice's grip reaches the cliffs; the ground really drops across one; the past tide's heat at its own dates.

## Pictures

Project files `sse4/handover-screens/TX2a-screens/`, with the script that took them. They show cliffs cleaner and straighter than real ones: no steps, slumps or branching.

## Left

- Squeezed ice and shrinking rock: thrust faults from the same ledger, taking over Mercury's S6 rule (the rest of TX2).
- Craters on tiny icy worlds come out far too deep (Miranda's reach tens of kilometres). Not from this work; reported to the coordinator.
- Simplifications are in the fudge register, `tx2a-*`.
