# L7q: the land out to the horizon read finer

31 Dec 2026, thread "Fix speckled clouds and flat land from space". From the takeoff film at about 90 km up off Cape
Canaveral: far coasts ran in long straight edges, and a flat green triangle stood in the sea where the Bahamas are.

Past the far ground (120 km from the site) the ground view laid the world's own map, a sample every 40 km on Earth, whatever
height the eye was at. It still does, at once; then it reads the same land at a level that suits the grid (7 km from 90 km
up, 12 tiles or so), on a grid twice as fine, and puts that one mesh in the map's place (`readWide` in `Surface.svelte`).
Nothing waits for it. A part that can't be read leaves the map as it was. Only flights, takeoffs and high peaks see so far.

Seen: the film's own view at 94 km before and after, in software drawing at the simplest quality (project files,
`sse4/handover-screens/L7q-screens/`). The triangle is an island with shallows round it. No test holds this. It is
asked for 2 s after the ground is laid (`WIDE_AFTER_MS`), so a landing skipped to the ground asks for none of it. On one
processor core (Mars, `starship-to-mars.e2e`): its points 0.10 s, its mesh 0.14 s, handing it over 0.12 s, apart.
Reading the tiles is the kernel's work and was not timed.

## Also here: two faults over Starbase from 2 km up, at full sharpness

Both come from drawing each pixel with several looks, and both were there before.
- **A net of sand over lakes and the shallow sea.** The depth of every ground face was read on the face, at the middle of what
  the pixel sees of it (`faceDepth`, `corner.ts`). Along each face's edge the bed and the water a metre over it were so read at
  two spots, 6 m apart on the PC, and the bed won. It is read at the pixel's middle again, one spot for both, and on the face
  only where that middle lies well off it, as at the horizon (`OFF_FACE`). Trap: WebGPU carries at most 16 numbers from the
  corners, and the land uses them all, so both depths come from the place it already carries (`placeOnFace`).
- **Bright green blobs in a line, with black dots.** The glow round single pixels of land with 10,000 times too much
  sunlight. The reflectance's numbers, carried across a face thin as a thread, came out near nothing, and the sum divides by
  them. They are held to the range of the table they are mixed from (`reflectanceSpan`).

Seen: the same view before and after in software drawing at full quality (`L7q-screens/lakes-2km-*.png`; no net, blobs or black
dots). The open sea's horizon from 2 m and 40 m up looks the same with the depth read either way; the slivers PX2 mended were
not to be had there, so that they stay away is not shown by picture. Not yet looked at on a graphics card.
How the blobs were found: each material marked its own impossible pixels in a colour of its own, then the ground marked which
part of its sum was wrong. Hiding parts of the scene misled: the picture softens between shots, and that alone removes them.

## The free camera check read two things at two moments

`free-camera.e2e` went red once here and once on another PR's branch (head 74d80ab2): "Vault is on the line of sight (515,339)". After "Look at", the side card opens about 50 ms later and the line of sight steps from 720 to 515, the world with it. The check asked where the world was, then where the line of sight was, and the card could open between the two. It now reads both at one moment, with the same 3 pixel limit.
