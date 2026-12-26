# GZ7: the Local stars rung, flown through

Alex, 26 Dec 2026: "the transition from galaxy to star group still needs works", and on the names: "the galaxy name stays even
when bigger that the galaxy and then swap to the star name to zoom to that - and the planet name to zoom to that."

Between about 10,000 light years across and the system's edge there was no picture: the rung was declared and held (GZ1), and
GZB1 crossed the gap in one fade. The hold (the star field changing once, CC6) names no particular star here, and
nothing is stored, so when the field changes this follows it.

## What was done
- **One picture from the galaxy to the system's edge.** Galaxy 3D goes on drawing: its light grows and thins out as the real
  stars come up in the same scene, under one light meter. There is no seam between the two rungs to fade over.
- **The stars are the kernel's own** (`renderer/src/way-stars.ts`): `sky_from_here` asked from four places on the way (25, 80,
  300 and 1,200 pc out, to V 5.5) and from the system, with `local_stars` for every star within 20 pc. Joined by address, each
  at its own place, so they pass the camera with true parallax. About 14,000 to 16,000 of them.
- **The target** brightens as the inverse square from a speck to a sun, on a soft spot of fixed size in pixels (one pixel's
  glare beat as it crossed from pixel to pixel).
- **The place** is the system's own star (`star_slot`), not its star cell. `sky_from_here` does not know a slotted system by its
  own address, so System True still shows it the Sun's sky, laid square; the flight goes to its real place, laid square too. A system with no slot uses the Sun's place, where its sky is
  already seen from (it used to stop at the whole galaxy).
- **No turn at the system.** A system lies at a slant in its galaxy. The turn between the two frames is spread over the zoom
  (`slantSeam` in `journey.ts`), and a cinematic path swings about a pole both share at the seam.
- **The square opens** into the page's whole room between 15,000 and 1,000 pc, and the middle moves to the system screen's.
- **The names** (`markGoalAt`): galaxy, then star, then world. The circle goes when the place outgrows it; the name stays until
  the next takes over.
- At a readable scale the system screen's widest is a few AU, so the stars stop at 200 AU and the rest is one fade.

The exposure, the clips and the soft spot are drawing choices: fudge row GZ7-local-stars.

## Seen on the way, not changed
`sky_from_here` gives `dir` along the galactocentric axes, while the kernel's text says x runs toward the galaxy's centre;
`local_stars` does run toward the centre. This draws each as it is. Putting it right moves the core golden, so it goes to the
coordinator, with the slotted system's sky above.

## Checks
- `way-stars.test.ts` (new), `journey.test.ts` (the slant seam on both paths, seven rungs), `journey-path.test.ts` (the names).
- `journey.e2e.mjs`: nothing but stars drawn over at least three factors of ten, with and without a star slot. It caught the flight going to the Sun's
  place for a slotted system.
- Frame by frame in the cloud (software drawing), straight and cinematic: project files `sse4/handover-screens/GZ7-screens/`.
