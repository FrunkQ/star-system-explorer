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

## ERISE3: standing at a moon from its world, and Sky from here at a moon (9 Dec 2026)
The trailer thread could not make "Earth from the Moon" on the live site: the Moon's world view is its Globe alone (no
3D chart, no Earth, no Look at), and Sky from here opened beside Mercury and said moons are not offered. Causes: no
world instrument drew the world where it is; the Window started from the first temperate world whatever was selected,
and it flies NAV's system, which carries planets only.

- World rail: **In space** (`workspace.gm.json`, a world line of the system chart): the system's 3D view framed on the
  selected world, turned to True if it was the flat chart (App `inSpace`). The rest of the system (above) puts the
  planet, the Sun and the stars round it, so Earth can be pressed and looked at from the Moon. Its place link is
  `#chart/world/<system>/<world>~system`; a link or a record without a camera frames the world. "Down a step" from the
  system's chart still opens the Globe. The object menu's camera moves stay on it at the world's scale (they used to
  jump the rail to the system). Look at selects what it looks at (FC4), so the place line then names that body.
- Kernel `window_view` `offset_au` (with `from`): stand that far from the body's centre, so the body is seen
  (`sse_nav::sky::Viewpoint::Near`). The Window offers each planet's moons under it ("Moon, round Earth"), asks the
  planet plus the moon's place (`ui-contract/window.ts` `moonOffset`: its distance and phase in its planet's plane,
  turned by `phaseAt`, the 3D chart's rule) and looks first at the planet. It starts from the selected world when it is
  one it offers. NAV's own model line still says moons are not drawn (true: other moons are not in the window), kept so
  the core golden does not move.
- The screen command door: `world` to the moon, `screen system` (In space), `camera <planet> look-at`; or `go` with
  `{scale: "world", world, instrument: "sse.workspace.gm"}`.

Checks: `sse-nav` `from_the_moon_earth_is_a_disc_two_degrees_across` (1.9° and resolved to the eye; no such body is
refused); `ui-contract/test/window-from-moon.test.ts`; new `tests/ui/in-space.e2e.mjs` (Kestrel: Tarn's moon In space
in True, Tarn drawn as a disc, Look at keeps the frame and the scale, Sky from here from the moon looks at Tarn);
`window.e2e` gained a from-a-moon step. place, bookmarks, system3d, walk and walks e2e pass; ui:test 1774 pass.
Headless Sol: the Moon In space draws Earth 28 px and the Sun; Look at Earth by the door turns to it; the link
reopens it. The Earthrise picture itself still wants the PC (faces read slowly in the cloud browser).

## ERISE4: a press on a far world keeps the frame (10 Dec 2026)
On the PC (RTX 4070, live site after PR 1066) a press on Earth from the Moon framed Earth, and a short Orbit drag that
landed on it jumped there. Cause: `pressAt` ran `press`, whose framing ladder frames what it presses (`pressFrames`
on Explore). A body of the rest of the system now only selects where it is drawn; Frame, Orbit and Enter stay in the
object menu and the steps strip. `in-space.e2e` presses the planet at the line of sight (red before, green after).
Seen on the same run, not this package's: no stars in True next to the sunlit Moon and Earth. LT6 draws faint light at
its true brightness and Auto meters a grey card in sunlight at the selected world, so stars sit about 2000 times under
the picture's floor; Manual at 30 s shows them (and burns Earth white), as a real camera would. Earth's blocky patches
at 275 mm come from its world picture (finer tiles), not from this drawing, which hands Earth to the same store and
asks finer ground by its drawn size like any world.
