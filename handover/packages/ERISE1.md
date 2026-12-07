# ERISE1: the rest of the system in True (7 Dec 2026)

Alex, 7 Dec: in True with the Moon selected "i cant see teh earth ... and stars"; "all system can be there (low low
polys in teh distance)"; "just spots of the right colour".

## Cause
System 3D draws one frame at a time: its centre and what circles it (`layout`, `layoutReal`). From the Moon there was
no Earth, from Earth no Sun, from the star no moons. Nothing was dropped from a draw list: those bodies were never in it.

## What changed
- `views/system-3d/src/bodies.ts` `restOfSystem`: every body the frame does not lay out, at its true place from the
  centre (down from the nearest shared parent, each step its distance and phase in its parent's plane, as the layout
  places), in the frame's display units at the scale true round the centre (Real's own; Readable's centre drawn 0.55
  across its true radius). Readable leaves out what circles a log-placed body; Real leaves nothing out. A body with a
  display-spread phase is left out.
- `System3D.svelte` (True only, not Mag): those bodies are drawn through the same `trueItem` as the frame's own, from
  the shared world-pictures store; past 2000 units each is drawn nearer along its line, radius shrunk in proportion
  (true angular size, inside the far plane and the sky dome); under 4 px across a world is a plain spot of its
  picture's mean colour, lit by the star; never under 1.5 px (Real scale's existing point-of-light rule).
- The light in a frame without the star comes from where the rest of the system has the star (it was the top
  planet's phase with a made-up 0.15 lift), so the Sun's disc and the day sides agree.
- A body drawn as a disc can be pressed, opened in the object menu and looked at ("Look at Earth from here") without
  leaving the frame; choosing it elsewhere keeps the frame.
- `layoutReal` for a world with no moons drew it ten display units a metre (the Moon 17 million units across, the
  camera inside it); it now draws the centre at Readable's size.

## Checks
`tests/ui/system3d-rest-of-system.test.ts` (Earth about 1.9° across from the Moon, opposite the Moon's place; the
Sun 0.53°; Readable and Real membership; the moonless Real scale, red on the old `layoutReal`). ui:test 1648 pass,
ui:check clean, free-camera, object-menu and render e2e pass. Headless Chromium (WebGL2): Earth with its picture
beside the Moon's limb against the stars; the Sun eclipsed behind the Moon. Screens in project files
`sse4/handover-screens/EARTHRISE-screens/`.

## Not done
- Stars arrived late: the sky read waited behind every world in view (PR 940). ERISE2 asks the brightest step
  (mag 4, about 1.4 s of kernel in headless Chromium) at once; the fainter steps and the dome still wait. Sol in the
  cloud browser: first stars 62-68 s to 14 s; first world picture 23-30 s to about 31 s (noise-level).
- The Body screen globe stays a portrait of one world (orthographic, a fixed photographic lamp): neighbours there
  would not be at a true phase. Stars behind it are SpaceBehind's.
- Composing a low Earthrise needs the camera near the ground looking at Earth; the close-up's grazing view always
  tips toward the frame's north, so "Look at" is the way today. Aiming tools are the free camera design's.
