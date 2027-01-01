# IL1: ships are lit inside by the number of their lights

Thread "Light ships from the inside", 31 Dec 2026. Stands on DK1 (PR 1572).

Alex, 31 Dec: "we need a default feature of all ships have indoor lights also linked to # lights - so rockys ship is dark".

## Built

- **One setting for both.** A build's `running_lights` drives its rooms as well (`indoorLights` in `running-lights.ts`). Said nothing: lit as
  usual, engines or none. 0: dark inside and out. Up: more of the rooms are lit, and one once lit stays lit (`roomsLit`). No new field.
- **Windows for any hull** (`hull-windows.ts`): each deck of a crew part gets a row down both sides, wherever the skin is open to space and
  flat enough to take a pane, clear of the ship's name. Found from the parts, never by hand. A part with ports or glass of its own keeps those.
  Every look at a part is along one line, so its faces are asked once: under 0.1 s on the biggest ship in the packs (it was 2 s by rays).
- **What is behind them** is `materials/rooms.ts`, as before. Two mends there: a pane on a shifted hull looked into the corner of four rooms;
  and `setLightsOn`, which nothing called, is now `setLights`.
- **On the ground** (`lit-rooms.ts`): a parked ship, a lander on its tail or its belly, and a base's rooms have the same windows, at a real
  brightness (a well lit office), so they are lost by day and show at dusk.
- **Behind an open door** (`bay-light.ts`): a strip under the ceiling lights the room, what is held in it, and what stands in line with the way in.
  It is worked out where it falls and spends none of the picture's lamps. It leaves the hull's outside alone.
- **Shipyard**: the slider is called Lights and says it lights the rooms too; "rooms only" for a build with no engines and nothing set.

## Who is dark, and why

- Blip-A: every part is `unlit` (her crew cannot see). Beside the Hail Mary, in one build, only the Hail Mary is lit.
- The Liberator and the For All Mankind craft: their lights were already set to none, and it follows from the link. Turn them up and their own glass lights.
- Real craft (`fittings: false`): no windows are added to them, and they are dark until somebody lights them.
- A wreck, on the ground or in pieces.

## Not done

- The room behind an open door is not lit on a thing standing on the ground (a rover garage), only in space and in the Shipyard.
- Towers' bands of windows and works halls (`works-pieces.ts`) stay dark.
- The light behind a door goes through what stands in the room: nothing there casts a shadow from it.
- True on the PC.

## Checks

`packages/renderer/test/hull-windows.test.ts`. Pictures: project files `sse4/handover-screens/IL1-screens/`.
