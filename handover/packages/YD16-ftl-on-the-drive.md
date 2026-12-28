# YD16: the universe owns the faster-than-light rule

Status: built 27 Dec 2026, thread "Plan voyages between placed systems". Alex, 27 Dec 12:30: "yes to all." to four recommendations: the universe owns the rule and a drive carries only its own numbers (parts yard design section 17, question 25); a fixed-time jump, a constant speed and gates first; the rule decides what an abort does; a ship comes out as fast as it went in unless the rule says otherwise.

## What changed

**Rules are a pack key, `ftl_rules`** (by id, every pack adds its own, base-nav the floor), in the shape links already read (`ftl.rs`). base-nav has one plain rule of each first kind: `ftl.jump`, `ftl.cruise`, `ftl.gate`. A rule gained `whole_parsecs`, `stopping` (`never`, `drops_out`; unsaid, a leg with a speed drops out and one with a fixed time cannot be stopped), `exit_speed` (`kept`, `rest`) and the place `near_star`.

**A ship's `ftl` replaces its `jump`** (no old saves to keep): the rule's id, a rating, fuel per parsec and per use, a tank, a longest leg. Days per jump, whole parsecs and the 100 diameters moved to the rule. A ship whose rule no pack in force carries has an inert drive, and the planner says so.

**The voyage finder reads the rule** for a ship's own legs: time, the crew's clock, and days getting clear at each end. A leg with a speed is a new means, `ftl`. Each leg keeps what it needs of its rule (`FtlLeg`), so a flight already made does not change if the rule is edited later.

**Cancelling goes by the rule.** At a speed the ship drops out where it is, as an `adrift` piece. A jump runs to its end and only the plan after it goes (`runs_on_to_s` in the reply). Before it has gone in, either stays by the star it was leaving. Gates and other ruled links are read the same way.

**Content.** Traveller's rule moved into its pack. The Meridian Reach, whose ships already claimed "starlane drives that are a setting rule", has that rule and two ships that fly by it.

## Checks
- `ftl_tests.rs`: 3 pc at 43 times light is 83.1 days; the same ship under another rule, and under none; near a star; stopping and exit speed.
- `flying_tests.rs`: a constant speed called off drops out where it is; a jump called off comes out where it was going, and before it goes in it can still be stopped.
- `flight.e2e.mjs`: a star drive shown and cancelled, a jump that runs on.
- Golden: five new cases in `areas/flying.jsonl`; no existing answer moves, core included.

## Left honest
- The finder knows only the star, so a limit set by a world adds no days.
- `exit_speed` works on a speed carried in (`enter_km_s`), but every planned leg starts at rest, so nothing fills it yet.
- Cost laws as blocks (so much per use, the wall), warm-up time, the drive fields in the Shipyard and a screen for editing a rule are not built. A tank gauge says "jump fuel" for any drive.
