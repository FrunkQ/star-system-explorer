# PV camera: players' screens take the sent camera and view

Design: `handover/design/SSE4-what-players-see-design.md` 4.1 ("send what you see"). Follows PV1 and PV2
(`handover/packages/PV1-PV2-what-players-see.md`), which made a send carry the whole record but left the players'
parts drawing their own camera. Thread "Send players the whole view", 9 Dec 2026, on the coordinator's word.

## What changed

- **The players' 3D stage (`views/system-3d/src/PlayerSystem3D.svelte`) draws the sent view.** The sent `view` is
  resolved by the same `viewOptions(SYSTEM_CHART_CONTROLS, view)` as the GM's chart, so seen from, Readable or Real
  scale, HUD, a "Seen from" re-pick (`framed`), exposure and Wireframe's look reach the stage as the GM's do. Nothing
  sent: the stage's own defaults, as before.
- **The sent camera is aimed through the stage's one port.** Each send with a new `pose` calls `ViewPort.aim`, which
  brings the pose's world to the centre and puts the camera there. The record is carried whole and handed to the port
  unopened, so a field the camera gains (PR 1127's Auto camera exposure, for one) reaches the players' side with it;
  nothing here copies the camera's or the lens's fields.
- **The GM's primary star is the system on a players' screen.** A players' scene draws the system itself where the
  GM's draws the primary star, so a pose about the star could not be placed. The send now names the primary
  (`ShownPlace.star`, set in the shell's `hereNow`), and the players' stage stands a pose about it by the system.
- **Without the world's size, the angle is taken and the distance kept.** A pose is said in metres about its world; a
  table not told the world's radius has no metres to stand by. `System3D`'s `camOfPose` then takes the angle, slide and
  field and keeps the stage's own distance. Bodies on a players' screen now carry `body.radius` where the audience has
  it (`fromPlayerScene`), and with it the camera stands exactly where the GM's does.
- **Refused, it says so.** A pose about a world this screen does not know is refused by the port; the screen keeps its
  own framing and says "The game master's camera could not be taken here (why)".
- **The lens is named, not drawn.** Lenses are drawn only by True, and the players' side draws no True yet (it would
  need the world pictures and light reads a players' seat does not have). A lens other than the eye's is said on the
  screen: "Sent seen through Infrared; this screen draws what the eye sees."
- The stage shows its turn as `data-yaw` and `data-pitch` for scripts, beside `data-dist`.

## Checks

- `tests/ui/steer.e2e.mjs`: the GM turns the 3D stage and sends from the Switchboard; the wall's stage looks from the
  same yaw and pitch (within 0.02 rad), keeps its own distance (the table is not told Kestrel's size) and says nothing.
  Seen red: with the aim taken out, the wall stays at its own angle (GM yaw -1.88, wall -0.6).
- Browser: steer, players, free-camera, switchboard, table, p2p, embed, party, landing-table ok; `npm run ui:test`.

## Honest limits

- True on the players' side is its own package: the lens, the sky and the world pictures all wait on it.
- In orbit (the players' globe) keeps its slow presentation spin; it takes no sent camera.
- The 2D players' chart has no camera; the Atlas and stills take theirs from what was sent already.
- While driving, the camera is still left off each follow (every turn would be a message to every screen); a send
  carries it.

## What is left on this track (stopped 9 Dec 2026 to save tokens; restarts in a fresh thread)

- **PV3** off-the-shelf sets and Roam: waits for Alex's two words (design question 5, section 9A).
- **PV4** (design section 8): typed screen names, Identify, and the rest of its list.
- **True for players**: the players' side drawing True, which brings the lens, the sky and world pictures with it.
- **Stills that hide what a role doesn't know**: the 19 in `handover/status/run-desk.md` (PV2a), each for its owner.
- In orbit taking the sent camera.
