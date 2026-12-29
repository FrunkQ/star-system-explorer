# GV2b: wheel tracks

Thread "Add drivable ground vehicles", 28 Dec 2026. Alex's words: "leave tracks?", "if dusty airless ground", "other worlds
it will be over" (decisions, 2026-12-27-ground-vehicles). Built on the landing blast's ground marks and the placed secrets.

## Done

- A drive leaves two ruts where the ground is loose and there is no air to wear them: the row of the ground table the drive flow
  already reads (`airless_loose`). It is a test of the ground and the air, never a list of worlds. None on rock, none under air. They do not fade.
- A rut is as deep as `sse.drive.wheel_sinkage` says the wheel sinks, and as wide as the wheel. Off its wheels for longer than
  one goes across, a vehicle leaves none until it lands.
- They are kept as groundworks: `ruts_m` on a shape is a pair of ruts that far apart, middle to middle, either side of its line.
  The heights know them (`groundlay.rs`), and the screen lays the same sum (`renderer/src/ground-works.ts`).
- They are written when the driver gets out, on Edit and Play, in one change that one Undo takes away. On Explore, and for a
  vehicle whose history is a pack's (LRV-1), they are drawn only while that site is up.
- Drawn up close as shape in the ground, and further off as tone and a tilt of the light in the True ground's shader, with
  no new texture: groups of eight runs, the twelve nearest groups.
- Tracks that come within 250 m of a hidden thing are kept as made for it, so players are not shown them until they know the thing.
- A vehicle just put down is known only to the game master. Driving one tells players' screens nothing of it; they follow on foot.
- Mended on the way: something landed on, or parked round, a moon from an SSE3 save was listed as elsewhere and never drawn, as that
  moon's address names no planet and the flight figures hold planets only. `ships_at` now places it at what the moon goes round.
- A click on one says "Wheel tracks" and how deep. The map of made ground leaves them out.

## Seen

In the app, True: LRV-1 driven 78 m at Hadley with a bend. Two ruts run back past the rocks, broken where it bounded.
Pictures: project files `sse4/handover-screens/GV2b-screens/`.

## Not here

- Players following along see the tracks once the game master gets out, not while driving.
- Ruts of different drives add their depths where they cross (fudge row GV2b-one-rut).
- One drive is made for one hidden thing, the nearest.
- Undo takes the tracks away, not the drive.
- Outside True, tracks show only in Wireframe's near ground.
- Not yet looked at on a real graphics card.
