# JD2 and JD3: a denser jungle, and a modular base

Alex, 25 Dec 2026, 21:06: "make it more jungly - the only clear patches being the camp and landing pad - muddy patch
between - landing pad lights flashing and floods arpund the area". 21:18, with the adventure and two maps: "maybe make
Greta Base looking like its modualr sellf using a few new ship parts".

## What was built

- **Growth.** Ixora's record sets `life.plants.growth: jungle` (VG7). Its star is a little whiter than the Sun: under an
  orange dwarf the same leaves were lit brown.
- **Worn ground** (`ground-tracks.ts`). A yard round each founded thing and the shortest tracks that join them, to the
  nearest way in, with a fork to each other door. No trunk stands there; crowns close over it. Mud, ruts and pools in
  `gpu-ground.ts` read the weather's own wetness.
- **Lamps.** Pad lights flash once a second (`flash_s`, never faster than twice a second, steady under reduced motion).
  Light towers of 400,000 lm. Lamps come on at dusk, in gloom and for a landing.
- **The flame is a lamp** (`flameLumens`): it lights the pad and the trees, and the camera's meter sees it.
- **Rooms** (`room-pieces.ts`, ten parts, look `room`): cells on legs. An edge that meets another room runs straight
  through; an open one is chamfered with windows or a door. The Shipyard and the ground draw the same pieces.
- **Modular base** (design `modular-base`), in the layout of the picture Alex sent. It has no slab: it stands level and its
  legs reach down. The older `ground-base` stays in the list.

## Choices

- The name in the app is "Modular base". Greta Base is the publisher's name, so it stays out of what ships until the
  licence has been read (plan 1A). Anyone can type any name on their own.
- "Floods" was read as floodlights, not water.

## Traps

- A level-0 ground node is tens of metres across. Clearing the plants of a whole node for a track left a bare field: only
  the far carpet is cleared by node now, and each plant is asked by itself.
- A room's edge may only reach into its neighbour's lean where its corners are square; beside a curve the moved-in outline
  crosses itself.
- `Shape` in `sse-nav/src/part.rs` refuses fields it does not know: a new drawing hint needs a line there too.

## Owed

A True look on a real graphics card: density and frame time with jungle growth, mud, the flame's light, the base.
