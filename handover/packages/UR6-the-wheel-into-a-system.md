# UR6: the wheel goes on from the stars round home into a system

1 Jan 2027, thread "Put every level on one engine". After UR5b. Design sections 0, 18.1, 27.

**What it does.** On the GM's screen, in True and Wireframe, one turn of the wheel goes from the whole web into a star system of the
campaign's and back. Six levels share one picture, one recipe of performance settings, one set of level widths and one hand.

- System sits in the one picture (`System3D.svelte` `levels`), so its own two canvases are not made there. Its frame is the system's
  own axes placed in our galaxy (`placeFrame`), read by `wayPlace` in the background; until it is read the wheel ends where it did.
- The wheel on the star map closes on the campaign system under the hand; within 3 pc, on the one in the picture. Only a campaign
  system is gone in to. Coming out it comes out at that system.
- A readable drawing keeps its own spacing inside and goes on at its outermost orbit's scale outside it.
- On the way out the picture leans over to the star map's north, and the worlds' names go once they are one with their star.

**Checks.** `local-galaxy.e2e.mjs` wheels into the system under the hand and back out in Wireframe. Unit: the widths and the frame.
Looked at in True and Wireframe in software, out of the Solar System and back in: project files
`sse4/handover-screens/UR6-screens/`.

**Traps**
- Near a system in True every other star is as good as at infinity: a star under the hand is not what the wheel means
  (`aim`, `LocalMap.svelte`), or it flies parsecs off past the one in front.
- The zoom limits must never jump past where the camera is, or a turn of the wheel throws the view back.
- The shared picture listens on its host: a view with names over the picture must give `camera.target`, or the wheel dies on a name.

- A blur (`filter: drop-shadow`) on a drawing that is zoomed far into costs 4 to 8 s a frame in software: Vector's grid glow is now
  a wide faint stroke. The page left stays over the next level as it goes in, so what is slow on it holds up the next level too.

**Not done.** The wheel inside a system still closes on its star: going on to the world under the hand is next. A map seen exactly
edge on in Wireframe has no point under the hand, so the wheel does not go in there. Chart has its own look at each level and no wheel
into a system (Alex, 1 Jan 2027). Players' screens have no live upper levels and keep a picture each. **Not looked at:** a real
graphics card, a phone.

Fudge UR6-into-a-system.
