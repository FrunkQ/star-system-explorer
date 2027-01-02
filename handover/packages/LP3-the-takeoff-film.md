# LP3: the film of a takeoff

## What was built

- **From where you stand on the ground**, pick a rocket the campaign's packs hold and a pad, stand it up and launch it
  (`TakeoffPanel.svelte`, `takeoff.svelte.ts`). A rocket too heavy for its engines lights, stays, and says why.
- **The film is data** (`takeoff-film.ts` `TAKEOFF_FILM`), cut by the climb's own marks: ignition, release, tower clear, the
  speed of sound, hardest wind, staging. Seven cameras, on the landing's bar with Moment and Play speed.
- **Fire and cloud** (`launch-fire.ts`, `gpu-launch.ts`) are closed functions of the climb's second, so the film can be
  stopped, run back or watched on another screen and shows the same picture. The jet widens as the air thins by the
  kernel's `jet_m`. The flame lights the pad, the cloud and the ground.
- **Players** see the same film from the same camera; their own screen works out the same climb.
- **Two old faults mended on the way**: the wide ground round a site was never drawn on Earth (an even grid's middle was
  read between two samples and came back empty), and the porthole was drawn over a ground view.

## Traps

- Find a stage's engines by their `mass_in`, never by key numbers: Apollo stacks hold interstages as parts.
- `data-film-now` gives the share of the climb the figures are for, not the one asked for a moment ago.
- For a clear sky at the Cape use 4 Dec 2026, 14:01.
- `drive-light.ts` (TV12) is an exhaust's own light in space; this flame is its soot burning on in air. They meet at the
  kernel's jet width. The air's flame could later take its soot from TV12's `sse.jet.*` in place of row LP3-fire's one heat.

- The climb is asked for through `one-ask.ts`, and must stay so. The page asks again at every refresh of its copy of the
  world, and used to throw away the answer on its way and go to the back of the kernel's queue. On two cores the climb was
  asked for three times and took 76 s to be shown in two runs of three, so `takeoff.e2e.mjs` went red online (60 s
  allowed; run 52541490735, 29 Dec 2026). Now the first answer counts, and it is asked for ahead of the page's other reads.

- **Names in shader code.** A real card (WebGPU) refuses a buffer called `where`, `from` or any other word its language
  keeps, and draws nothing; WebGL2 online takes it. The takeoff's cloud and a broken ship's debris were both missing on a
  real card for this (29 Dec 2026). `shader-words.test.ts` reads every name; the texture room's `launch` scene draws them.
- Two plates of the mount shared one top plane and flickered. `launch-pad.test.ts` now looks for that in every pad.
- The camera on the hull rode on the side facing the ground and showed the Earth over the sky. It rides on the other side.
- The film script stands the pad at Launch Complex 39A, 28.6084 N 80.6043 W, at 17:00 UTC on a dry day it looks for.
- The Cape has had a forest since RN1 (29 Dec 2026), and it grew up to the mount and hid the rocket. One rule now keeps woods
  off everything built and every landing place (`clearedTo`, `clearing` in `ground-built.ts`; fudge LP2-cleared), on any
  world with plants: a thing's own ground and three of its heights, one height for a craft in the wild or a landing deck (Alex wants the
  jungle close round its pad, 25 Dec 2026). It replaces a
  fixed 9 m round a landing. Grass and stones may still lie there. The camera 3.5 km off stands on a mast over the tops.
- The second look (RTX 4070, 30 Dec 2026) found red stripes at the arms' ends: rails and end block shared a plane. The check in
  `launch-pad.test.ts` now asks every face of every pad. It also found dashed pale lines over the lawn: pinholes where two
  of the ground's levels meet (`gpu-ground.ts`, one cell of the coarser now runs on under the finer's rim).
- The flame tears before it ends only if the jets lying over one another count as one; a puff's lumps must be gone before the
  square it is drawn on ends, or the smoke has straight edges.
- The whole film in 4K on the RTX 4070 (30 Dec 2026) showed three faults after 57 s. The escape tower fell back through the
  rocket: what is shed off the front now has its own push, ahead and to one side. The picture jumped at the parting: the
  camera's place was read from what is left of the rocket, which shortens in one picture; it now goes over in 6 s. The
  high flame shrank in one picture: between a burning sample and a shut one the jet's width went to nothing halfway.
- From high up the sea had wide rings and the horizon hard dark lines. The view tables (`ground-air.ts`, every ground view)
  stepped the air from the eye outward, and from 92 km the air is all at the far end: 43% out there, 113% from 200 km. The
  steps now start where a look meets the air, and the tables' rows crowd to the eye's own horizon (8% and 7%). Near the
  ground nothing changes to speak of.
- A flame going out thins as it dims, and is out by the parting: at its old thickness it stood there as a dark shadow (the
  second 4K film, 30 Dec 2026).
- The third film was stopped (30 Dec 2026): white all the way up. The deck's pattern starts at a lump, so every site stood
  under cloud on every day with any cloud at all. A dry site now stands at a place in the pattern picked by the day and the
  site (`standsAt` in `ground-weather.ts`), under cloud as often as the share says; where rain falls it stays under the lump.
  The weather card says what stands overhead. The film's day is 5 March 2027 (`--from-day 99`): open over the pad and along
  the whole look of the camera 3.5 km off.
- Seen through cloud the flame was a dark streak: it hid all behind it, the cloud in front too. It hides as much as is seen
  of it (`seen` in the paint). The picture fell from 4K to 1080p in stills taken with the picture's time running: the film
  script now holds it for every picture, and on a card stops at once if a picture is not the size asked for.
- The fourth was stopped too (30 Dec 2026): the orbit view's cloud picture is laid some way into the landing and closed the
  open sky. That picture's pattern is placed by the world's name alone (`coverOffsets(seed)`), so its banks lie over the same
  ground every day, and one lies over the Cape on every day with cloud. Not mended here: it is every world's picture from
  orbit. `data-cloud-from` says `laying` while the picture is read, and a film may ask for the site's own sky (`sse-film-sky`),
  as this one does.
- Alex, 30 Dec 2026: "the gantry looks all wrong... attached to the spaceship rather than the gantry as they swing away". Each
  arm is fixed at the middle of the tower's face but turned about the tower's corner, 6 m to one side, so its root left the
  tower. It now turns about a pin at its own root's side (`moves.arms` in `launch-pad.ts`), through a right angle, until it
  lies along the face. All go east: the camera at the tower's top stands to the west, and an arm swung that way hid the
  rocket. The test follows every arm of every pad's tower all the way round. `--stills 0.155@pad` looks from another camera.
- From above, the ground kept clear round a pad was a smooth dark disc (Starbase from 2 km on the RTX 4070, 31 Dec 2026): it
  kept the colour of the trees taken off it, and ended at an exact circle. Ground people keep is now a meadow, lighter than a
  wood, and the wood thins toward it by the plants' own cover, so its trees, its far carpet and its colour go together
  (`keptAt` in `ground-clipmap.ts`, `keptOpen` in `living-look.ts`). A craft's own small landing place is as it was. Seen in
  software drawing at the Cape. On the card at Starbase that fringe took far too many trees off the skyline (it reached
  540 m past a 450 m clearing), so it now ends within 200 m (`KEPT_EDGE` 0.8 to 0.3); the new fringe is still to look at there.

## Not done

Sound (`handover/design/SSE4-engine-sound.md`), launching on the campaign's own clock, and the film in True on a real card.
Fudge rows LP3-fire, LP3-cloud, LP3-film. Tests: `takeoff-film.test.ts`, `tests/ui/one-ask.test.ts`, `tests/ui/takeoff.e2e.mjs`.

## On to orbit (31 Dec 2026)

Alex, on the seventh film: "will it also eject 2nd stage or is that a follow on film?" The one film now goes on until its
engines are out in orbit: 130 s for a Saturn V, of which the first 54 are as they were.

- A mark may name the second (or third) of its kind (`nth`), so a rocket with two partings has both and one with a single
  parting has neither shot of the other.
- **`parting`, a new camera** ("Next stage"): on the stage above, over its own engines, looking back as the one below falls
  away. It is on board, so the bang and the rumble are heard there and nowhere outside (Alex, 31 Dec 2026). It stands far
  enough out to see past a ring that flares to a wider stage.
- Once in orbit it glides on for 7 s (`ascentAt` past its last sample goes on as it went).
- Beside, the camera keeps its distance by what is left of the rocket, so a third stage is not a speck.
- Hydrogen's flame is nearly unseen in sunlight, as in life. It is not brightened.
- The day for the film to orbit is 1 July 2027 (`--from-day 217`): dry, low cloud over 35% of the area at the Cape and over
  the sea down range. After the winds and sea temperatures changed, 5 March came out fully overcast with rain. Each day of
  a year was read through the kernel (`weather`, `place`) at 17:01 UTC. The day it takes counts from the universe's
  beginning (`weatherDay(fromPresent(...))`), not from J2000: a count from J2000 answers too, with another day's weather.
