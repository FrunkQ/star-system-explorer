# UR6: the wheel goes on from the stars round home into a system, and on to a world in it

1 Jan 2027, thread "Put every level on one engine". After UR5b. Design sections 0, 18.1, 27.

**What it does.** On the GM's screen, in True and Wireframe, one turn of the wheel goes from the whole web into a star system of the
campaign's, on to one of its worlds, and back. Six levels share one picture, one recipe of performance settings, one set of level widths and one hand.

- System sits in the one picture (`System3D.svelte` `levels`), so its own two canvases are not made there. Its frame is the system's
  own axes placed in our galaxy (`placeFrame`), read by `wayPlace` in the background; until it is read the wheel ends where it did.
- The wheel on the star map closes on the campaign system under the hand; within 3 pc, on the one in the picture. Only a campaign
  system is gone in to. Coming out it comes out at that system.
- A readable drawing keeps its own spacing inside and goes on at its outermost orbit's scale outside it.
- On the way out the picture leans over to the star map's north, and the worlds' names go once they are one with their star.
- Inside a system the wheel closes on the world under the hand, kept to for the whole turn, and that world's own frame (its moons
  round it) takes over with the camera where it stands (`acrossFrames`, `bodies.ts`). Going out it gives back the same way, and the
  star comes back to the middle as the system is framed. At Real scale nothing moves as frames change over; in Readable the moons
  and the other worlds change places there, for the two are drawn by different scales (fudge UR6-into-a-world).
- The wheel opens no card. One already open follows the world.
- With nothing chosen, the world the camera is over counts as the chosen one (`chosen`, `SystemPicture.svelte`): its ground is read
  and the wheel goes on down to it in True (DN5). Seen in software: one turn from the Solar System to 3 km over Mars.
- The last picture from orbit stays over Land's page until the ground has drawn (`LevelPicture.hold`, `reached`), then fades.
- The ground is first drawn at orbit's exposure and the camera opens to its own reading over 2.5 s of pictures drawn (`openedUp`,
  `Surface.svelte`, fudge UR7-opening): orbit's one exposure is 3 and Mars's ground reads about 7, so it went from brown to pink.

**Checks.** `local-galaxy.e2e.mjs` wheels into the system under the hand and back out in Wireframe. Unit: the widths and the frame.
`system3d.e2e.mjs`
wheels on to Vault and back out. `wheel-to-ground.e2e.mjs` (True, the PC's list) goes from
the Solar System to the ground of Mars with no blank frame. Unit: `system3d-across-frames.test.ts`. Looked at in True and Wireframe in software, out of the Solar System and back in: project files
`sse4/handover-screens/UR6-screens/`.

**Traps**
- A world on a tilted orbit is drawn off the plane, so the camera's slide has a height (`pan[2]`): every step of the wheel carries
  it, across frames too.
- Near a system in True every other star is as good as at infinity: a star under the hand is not what the wheel means
  (`aim`, `LocalMap.svelte`), or it flies parsecs off past the one in front.
- The zoom limits must never jump past where the camera is, or a turn of the wheel throws the view back.
- The shared picture listens on its host: a view with names over the picture must give `camera.target`, or the wheel dies on a name.
- The wheel must open nothing over the picture: a card that came up under the hand took the rest of the turn.
- A blur (`filter: drop-shadow`) on a drawing that is zoomed far into costs 4 to 8 s a frame in software: Vector's grid glow is now
  a wide faint stroke. The page left stays over the next level as it goes in, so what is slow on it holds up the next level too.

**Not done.** The ground (UR7): Land is still a page with a picture
of its own and a light meter of its own, and the way back up is a cut. A map seen exactly
edge on in Wireframe has no point under the hand, so the wheel does not go in there. Chart has its own look at each level and no wheel
into a system (Alex, 1 Jan 2027). Players' screens have no live upper levels and keep a picture each. **Not looked at:** a real
graphics card, a phone.

Fudges UR6-into-a-system, UR6-into-a-world, UR7-opening.

Seen on the PC, 1 Jan 2027 (head 753e7f71): the system asked where its star stands while the start sheet was still over it,
so `fresh` was red; it now waits for the sheet to go. Going out by the wheel, the galaxy's address names our own
(`#chart/galaxy//home`), which the True part of `local-galaxy` now expects. `run-through` was also red twice: the table drew
the lander's lamps later than 15 s. In software main and this branch take the same time over it (41 to 47 s), so its cause
is not known yet.
