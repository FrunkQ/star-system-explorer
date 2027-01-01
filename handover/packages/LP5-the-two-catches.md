# LP5: Flight 16 takes off, and both its stages come home to the arms

Alex, 31 Dec 2026: "will we see a starship takeoff and landing film for Flight 16, recorded as a travelogue to replay?"

## What was built

- **Any rocket's stage can fly home.** A build's part says how (`comes_home`: what it keeps, the engines it burns, how it meets
  the air, how far up it is held). `rocket-stages.ts` reads it, `stage-home.ts` asks the kernel (`plan_hop`, from the climb's
  own letting go) and lays the answer beside the climb on one clock: place, attitude, engines lit, arms shutting, cameras.
- **The takeoff film** with a stage that comes home (`HOME_FILM`) goes on after staging: the burn back, the fall, the arms, held.
  A rocket with none has the film it had. "Flying home" is a camera of its own.
- **A craft can be caught.** A build's part says `caught: { held_m, rocket }`. On Land such a craft comes down to a catch pad
  sized for that rocket (`catching.svelte.ts`): the kernel lands it on a deck as high as it hangs, it turns to bring its
  fittings to the arms, they shut on it, and it hangs there. "Caught by a tower's arms" turns that off. The film is
  `CAUGHT_FILM`: from the ground for the last of it, so the turn upright and the catch are one shot.
- **A lander with its own shapes is drawn with them on the way down** (`formedParts` in `ground-built.ts`): nose, flaps and tiles.
  Before, the ground drew every such craft as plain drums.
- **Players** are sent both (`LaunchShow.home`, `LandingShow.arms`); only the game master's kernel plans a hop.
- **Starship V3** in `sse.spaceflight-parts` 0.1.10 has both, and its engines now state their impulse at sea level and in vacuum:
  it could not be launched before.

## Checked

Flown by the kernel from the pack's own figures: it reaches orbit; the booster is let go and caught within 5 s of SpaceX's
published 140 s and 389 s. Tests: `packages/renderer/test/stage-home.test.ts`,
and `tests/ui/catch.e2e.mjs` (both catches, on the game master's screen and a player's; ui more, group 2).
Looked at with the software picture only: `scripts/trailer/takeoff-film.mjs --craft starship-v3` films the ship. True is for the PC.

## Not done

- The booster brakes at 5.1 g against the 5 g we allow it, so the plan says "danger". The limit is ours.
- The ship lands on its three engines for 5 s, from 190 m over the arms; how long the real one burned is not published.
- A postcard cannot yet start a launch or a catch: that follows "Put journeys in packs as travelogues". The launch's heading
  (`LaunchShow.heading_deg`; Flight 16 flew about 106.5°) is read but nothing sets it yet.
- What is drawn by eye is fudge row LP5-home.

Looked at in True on the graphics card (31 Dec), and mended here: a stage of many engines had its flame gathered into nine (nineteen now),
picked round its rings, but engines of one ring differed in the last figure of how far out they are, so six stood on one side
and none in the middle, and the fire came out as separate jets (`flameAt`, gate in `stage-home.test.ts`). At ignition the
flame's box began level with the deck and fought it in stripes: it begins just under it (`gpu-launch.ts`). The ship's film
starts once its card is closed. The ship's engines light only once it is upright; the real one lights them to turn. That is
the descent's own physics, taken by "Land and launch any ship anywhere". `find-anywhere.e2e` carries PR 1561's mend.
