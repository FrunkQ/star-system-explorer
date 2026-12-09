# CLK4: one picture time that can be held and stepped

Thread "Give every 3D view one camera port" (world stage step E's follow-on), 7 Dec 2026. Asked by the coordinator with
Alex's yes (15:03): "make picture time one clock on the stage that can be stepped, so the Grand Zoom and films can be
captured frame-exact", building on track CLK (CLK1's picture clock and `ws.clock`).

## What was there
CLK1 says which campaign second a picture shows at a given moment (`clockAt(clock, wall_ms)`), but the moment itself
was the page's clock: the stage's frames came from `requestAnimationFrame`, the workspace anchored `ws.clock` on
`performance.now()`, and about fifteen motions ran their own frame loops (the ruler's play, System 3D's fly-in, the
journey, the satellites' play, the formation replay, the sky's fade-ins, the descent, the builder's turn, the player
chart's drift, the small-body strip). Nothing could stop time and move it on by an exact amount.

## What changed
- `ui-contract/src/picture-time.ts`: `pictureTime` (`now`, `held`, `hold`, `step(ms)`, `release`, `onchange`),
  `pictureFrame(fn)` in place of `requestAnimationFrame` for anything that moves, `pictureNow()`, and
  `makePictureTime(page)` for tests. Running, picture time is the page's time; held, it stands still; each step moves it
  on by exactly that much and runs one frame of every motion waiting, so a stage has drawn the stepped moment when the
  step resolves. Release carries on from the held time without a jump.
- The stage asks its frames of the picture time; `StageFrame.now` is picture time, so camera travel (the port's aim),
  `clock_s` and every view's own motion read it. The governor and the rest clock time the work on the page's clock, so
  a held picture still settles and sharpens; rest frames redraw the last drawn moment.
- `ws.clock` is anchored on picture time; the ruler's play advances campaign time by picture time (every step while
  held); System 3D's fly-in, the journey, Nearby's play, the formation replay, the sky fade-ins (System and Land), the
  flown descent (Land and the way down), the builder's turn, the player chart's drift and the small-body strip moved
  onto `pictureFrame` / `pictureNow`.
- `globalThis.ssePictureTime` is the handle scripts use (`hold()`, `await step(1000 / fps)`, capture, `release()`),
  until the screen command door (DR3) carries these as commands.

## Left on the page's clock, on purpose
Work budgets and timings (finer tiles, stills, photographs, the governor, status throttles), menus and the ruler's
window glide, the guide's walk, Fly's key loop (it is the hand, not the picture).

## Checks
- `ui-contract/test/picture-time.test.ts`: held stands still, exact steps, one frame per step, cancel, release without
  a jump, listeners. `renderer/test/stage-door.test.ts`: the stage and the moved views ask the picture time for frames.
- system3d.e2e: playing at a day a second, held the star stands still for 600 ms, a step of 1 s turns it, a step of
  nothing draws the same moment, released it runs on. journey, cluster, formation, surface, ship-builder, free-camera,
  black-hole, ships and stations e2e pass.
