# UR5b: the wheel goes on from our galaxy to the stars round home

1 Jan 2027, thread "Put every level on one engine". After UR4e. Design sections 0, 18.1, 18.2, 18.4 (named UR5b: a UR5a log exists).

**What it does.** On the GM's screen one turn of the wheel now goes from the whole web to the campaign's own systems and back, in
True, Wireframe and Chart. The five top levels share one picture, one set of level widths and one hand.

- The wheel in our galaxy closes on the campaign's own system (`wayPlace`), not on the centre, and no longer stops at a few kpc.
  On a drawing that place is marked "Your systems".
- **True**: Local stars sits in the one picture. The stars of its sky are asked for on the way in. The galaxy's gas and glow stay
  behind the near stars and fade as the camera goes in among them. The picture leans over on the way, since the sky's north is
  the galaxy frame's down.
- **Chart and Wireframe**: the star map is a page of the one picture, and is drawn at any width, its grid ruled wider as it goes out.
- The turn that came in from the galaxy goes on to the centre system wherever the hand is; after a pause the wheel goes to what is
  under the hand, as before.
- `starMapFrame`, `orbitIn` (`renderer/src/stage/level-picture.ts`): a place in space on the star map's own axes, once, for all.

**Mended after the first push.**
- A level kept behind another is turned into the front one's axes (`liesAs`, `StageCamera.axes`): our galaxy's gas stood the wrong
  way round behind the near stars once those had drawn. It now keeps its place as they come up (looked at in True, software).
- A turned map on the page left out the marks on its far half, the centre system among them: a page has no eye to be behind.
- Marks and names grow to 2.5 times at most as the map is zoomed into. The view stays still as more stars are read. With nothing
  placed, the map centres on the system you are in.

**Removed.** The star map's own wheel, drag and pinch code, and `dragTurn`: the shared hand does it (so a phone can pinch the chart,
and a turned map may be seen from underneath, as in True). Its jump to the galaxy's screen past the last notch is only for a map
with no place in our galaxy.

**Checks.** `local-galaxy.e2e.mjs` wheels out to the galaxy and back in Wireframe and Chart on every run. Unit: level widths, frames,
the leaning hand, the far exposure. Pictures: project files `sse4/handover-screens/UR5b-screens/`.

**Traps**
- Above the disc in the galaxy is below it on the sky's map: pitch changes sign at the join, and nothing else may be turned.
- `LocalMap` has two cameras: `own` in parsecs (True's) and `page` in map units (the drawings').
- With no sky read yet the near stars alone must not set the exposure, or each one burns out.
- The map of systems centres a lone system on the one looked at only when the wheel brings it (`LevelPicture.crossing`).
  Any other way there the shell still holds the last one for a moment, and a slow machine put the wrong system under the
  hand (CI, 1 Jan 2027; check in `tags.e2e.mjs`).
- The shared picture answers whoever asks for a whole picture while one is being looked at (`drawnWhole`). Before, that
  one waited for ever on a slow machine, and the level left lay over the galaxy. Seen at CPU x5 and x8; cleared after.
- With `--screens` a test's page is twice as sharp, and Chromium then hands it half of each wheel turn (60 for 120; a third
  at three times). Count notches in `120 * devicePixelRatio`. CI runs with it, so run a wheel test that way before a push.
- A test that turns the wheel until a level is drawn must rest while `[data-between-levels]` shows. A slow machine draws the
  level late, the hand is on the picture between, and the wheel goes past it to the next (CI, 1 Jan 2027).

**Not done.** Local stars to System is UR6. A map whose unit is no length has no place in the galaxy, so the wheel ends there.
Players' screens have no live upper levels. **Not looked at:** a real graphics card, a phone.

Fudges UR5b-behind, UR5b-lean, UR5b-among.
