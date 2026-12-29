# LP4: a tower with two arms that catches a stage

Alex, 27 Dec 2026: "we need to update the space pack to have starships first fully reusable flight success. to get in th enew
starship models and launch sites". Three packs need the tower: Starbase, Flight 16 and Louisiana.

## What was built

- **A fourth look of `launchPad`, `look: "catch"`**: a lattice tower, a carriage that goes round it, two arms hinged on the
  carriage, a low mount and a flame trench that runs east to west, clear of the tower's foot. It is sized from the rocket and
  belongs to no company or pack.
- **`catch`** in the ask says how the arms stand:
  - `stand`: `"open"` (missing: this), `"closed"` (drawn in with room to spare) or `"holding"` (against the skin);
  - `at_m`: the rails' height over where a rocket's nozzles stand. To hang a stage by pins 63 m up it, with its nozzles 10 m
    over the mount, ask for 73. Kept to what the carriage can reach;
  - `held_m`: how wide what they hold is (missing: the rocket's width); `arm_m`: hinge to tip, where a real one is known.
- **`tower_m`** in the ask: the tower's top over the ground, where a real one is known.
- **`moves.catch`** in the answer, for a film to swing and lift them: the carriage's and arms' keys, each arm's hinge, the
  angles for open and holding, the rails' height and how far they can ride. What they hold has its middle on the pad's.
- The arm that fills the upper stage is there only while the arms are open and the carriage is not at its height.
- **One stands ready** in the parts pack: "Launch pad, catch tower".
- `works-pieces.ts` turns pieces by quarters; a catching arm alone turns by any angle.

## Not done

- Nothing flies home to it. What a caught landing could reuse, and what is missing, went to the coordinator.
- The film leaves the arms open; nothing swings them yet.
- Sizes with no source are in fudge row LP4-catch.

Tests: `packages/renderer/test/launch-pad.test.ts`.
