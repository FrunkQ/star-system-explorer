# LP2: a launch pad for any rocket

Alex, 27 Dec 2026: "maybe even add a launch pad so we can see a takeoff video".

## What was built

- **`launchPad(ask)`** (`packages/renderer/src/launch-pad.ts`): a pad set out for the rocket that will stand on it, from its
  height, its width at each height, where it can be held and what its tanks take. Three ways of building one: Apollo (a
  raised pad, flame trench and red tower), Modern (a low mount, slim tower, lightning masts) and Frontier (a ring on legs).
- The answer is an ordinary build of palette parts, so it can stand in any campaign and be changed in the Shipyard.
  `bare` leaves out the ramp and tanks, for a pad among others that share them.
- **New pieces** (`launch-pieces.ts`): lattice tower, swing arm, hold-down clamp, trench walls, launch mount, ring, ramp.
- On sea or low ground the pad stands on a platform at sea level.
- **Three stand ready** in the parts pack (`STANDING_PADS`), so the Base yard offers them under "Stands by it" in any campaign.
  After a change to `launchPad`: `node scripts/launch-pads.mjs`, then `python3 scripts/build-base-parts.py`; a test says when.
- The yard's list of rooms leaves out bare structure, which nobody lives in.

## Where things are

The rocket's middle is the build's middle. Heading 0 puts the trench north to south, the tower on the north and the ramp
from the south. `moves` names the arms and clamps that swing clear. Keep `launchPad` and `PadAsk` as they are named: the
space centres and Starship work call them.

## Not done

A booster that flies back, a catch tower, and a dozen pads in one place. Each has room left for it.
Fudge row LP2-pad. Tests: `packages/renderer/test/launch-pad.test.ts`.
