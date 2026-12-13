# FC8: the three camera moves made easy to frame with (10 Dec 2026)

Thread "Make camera moves easy to frame with". Alex, 10 Dec 2026 09:07 to 09:11 UTC, framing an Apollo 8 Earthrise by
hand on the Moon's In space: the moves did not give him control, "I always approach on the same plane", the role of each
was unclear. His roles: **Orbit** keeps the object in the middle, you only circle it and zoom; **Look around** keeps your
position and looks every way; **Fly** goes anywhere, "roll, pitch... more like a flight control", "make the fly work like
SE" (SpaceEngine's scheme, written fresh), right button to pan, an on-screen HUD (artificial horizon, arrows at nearby
off-screen things), finger controls on phones, and a way to stand at the right place over a world.

## Where today's moves departed from the roles (found on main at 2865eaee)
- Orbit was a turntable stopped at 1.45 rad either side of the frame's plane: never over a pole, so every approach kept
  near the same plane.
- Look around turned about the frame's pole even near a world, so a grazing view's horizon tipped as the head turned,
  and it ignored any roll.
- Fly steered by the same pole-bound head (it could not loop, and roll was only a slider in the Zoom panel); A and D
  slid level with the plane and E and Q went up and down the pole, whatever the picture showed.
- Nothing said what each move was for, and no HUD helped once the subject was out of sight.

## What changed (one controller, renderer `stage/control.ts`, so every 3D view gets it)
- `turnCam`: where a view allows a tilt of a right angle or more, the orbit goes on over the poles with no stop. The
  picture never flips (the roll takes the half turn) and a sideways drag keeps the hand's way upside down. Views with a
  smaller limit (and no roll) keep the old stop. System 3D now allows it; the arrow keys go through the same sum.
- `turnHead` (Look around): a tripod head about a vertical the view gives (`CamInput.vertical`): near the world at the
  centre (within six radii, as Level the horizon) its local vertical, else the pole. The horizon stays level as the head
  swings; any lean the picture had is kept. With the pole it is the old head turn exactly.
- `steerCam`, `steerByDrag`, `panFly` (Fly): turns in the camera's own frame with no pole (loops and rolls), the head
  following the hand on a drag (as a space sim); the right button (or Shift, or two fingers) slides across the picture;
  the wheel and a pinch go forward and back (`FLY_WHEEL_S`); `flyCam` moves along the picture's own axes, roll included.
  Keys: W S forward and back, A D sideways, R F up and down the picture, Q E roll (`FLY_ROLL_PER_S`), arrows steer, Shift
  faster. E and R are kept from the shell while flying, as E and Q were. Two fingers twisting roll.
- A right-button drag in Fly eats the menu it would otherwise open; a right press still opens it.

## System 3D
- One line under the moves says what the move in use does and what the mouse, wheel and keys do; each button's title has
  the full list; on a phone the line (in fingers) sits under the moves in the Zoom panel.
- Fly's HUD (`ui-contract/src/camera-hud.ts`, pure, tested): the level line and a pitch ladder against the vertical, the
  wings at the middle, pitch, bank, height over the world and speed, and arrows at the edge toward the six nearest
  worlds out of sight (the rest of the system included, so Earth from the Moon). Marks for tests: `data-fly-hud`,
  `data-hud-pitch`, `data-hud-bank`, `data-hud-marks`, `data-camera-hint`.
- Stand over (Zoom panel, a world at the centre; on Readable the height is against the drawn world itself): latitude, longitude (typed as 11 S, -11, 114 E) and height
  in the world's own axes (x to longitude 0, z its pole). "Stand here" puts the eye there looking level along the way it
  looked, horizon level; then Look around or Fly from there. Marks: `data-camera-over`, `-lat`, `-lon`, `-height`,
  `data-camera-stand`.
- The close-up's grazing tip tips toward the pole the picture's up leans to, so an orbit carried over the pole does not
  turn the horizon upside down.

## Record
Nothing new on the record: roll was already kept as the pose's `up` (FC5). A round trip test shows an orbit over the
pole and a looping, rolled flight come back exactly (`stage-moves.test.ts`).

## Tests
- `packages/renderer/test/stage-moves.test.ts`: over the pole with no jump of the picture's up and the subject in the
  middle; the old turn exactly when level; Look around keeps a world's horizon level; Fly loops and rolls and moves along
  its own axes; the right-button pan; the record round trip. Each would fail on the old code (the old orbit stops at the
  limit; the old head ignores the vertical; the old head cannot pass 1.5 rad), so the gates are not hollow.
- `packages/ui-contract/test/camera-hud.test.ts`: horizon offset and bank (absolute), arrows nearest first and none for
  what is in view, a place over a world round trip, angles as typed.
- `tests/ui/free-camera.e2e.mjs`: R rises and E rolls without changing desk; the HUD shows.

## Not done, honest
- Orbit still tips toward the horizon in the close-up (Alex's 25 Nov grazing orbit), so close in the subject is not
  in the middle. Look around and Fly are the moves for a horizon now; question 1 to Alex.
- No GPU check on Alex's PC yet; headless shots only. A phone's twist and pinch need an eyeball on a real phone.
- The Moon's ground looking dark and smeared in his shot belongs to the ground work, not here.

## Follow-up: the ground under a held camera (10 Dec 2026, found on Alex's PC)
The thread "Shoot Earthrise from Apollo 8's spot" stood the camera 110 km over the Moon looking at Earth: the Moon showed
as a dark stand-in ball though the Sun was 78° up there. Three causes, all fixed:
- System 3D reported the ground under the camera (`onground`, `groundUnder`) only while orbiting close in, never for a
  held camera (Stand over, Look around, Fly). Now any camera near the world at the centre reports it.
- The finer ground (the near stack in SystemChart) was laid only on the chosen world; "Look at Earth" makes Earth the
  choice. Now it is laid on the world under the camera, chosen or not, and that world is read first like a chosen one.
- The stack was aimed only when a new view came; a camera standing still never asked again once the world's ground
  arrived. The effect now runs again when the faces land.
Test `tests/ui/stand-over.e2e.mjs` (Sol, the Moon, Earth chosen, the camera still): the ground under is the Moon, its
face is read and its stack laid. Seen red with the System 3D fix out (no ground under) and with the re-aim out (no stack
after all 42 worlds were read). Marks: `data-ground-under`, `data-centre-face`, `data-stack-body`.
Not checked: the dark strip along the limb when the ground is drawn needs Alex's GPU to see whether it remains. Zoom
assumes a 35 mm frame (Apollo's 250 mm on 70 mm film is 109 mm here); a film or sensor format belongs to the
camera-style controls thread, not here.
