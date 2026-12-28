# BM5: a mined-out asteroid

Thread "Build a procedural base maker", 27 Dec 2026. Follows BM2 (works round an asteroid) and BM3 (mines that dig).

Alex, 26 Dec: "we have proper astoid generation engines - this was more a test for how to place on a small object"; "maybe best wait for
teh mining out stuff to settle so you can make holes and pop in truss like scaffolding for elevators. into these holes. so it looks mind".

## Built

- "Round an asteroid" asks the kernel's `small_shape` for a lump of its own, another for each "Another one", and `mined-rock.ts` draws it with
  the small bodies' own shape and craters (`lumpRadius`), at the brightness the kernel gives it.
- One end is cut flat and a stepped pit goes down from it. In a mine it holds exactly the kernel's `pit_m3` (a test adds up the mesh), and the
  rock is big enough that no more than 12 percent of it is gone. Three lifts on open frames (`works-lift`) stand on the pit's floor and come up
  past its rim, bridged at their heads, with lamps on the walls. The plant stands round the edge.
- One shape is read by the drawing, the belts and the plant (`rockReach`), so nothing is strapped into the rock.
- A rock is one piece (`Piece.rock`), so the maker's small picture, the Shipyard, Wireframe and True all draw the same one. It has a material
  of its own, `asteroid`. A part may be sunk into what it stands on (`sink_m`).

## Checks

`base-maker.test.ts`: the volume dug, the lifts on the floor, the plant clear of the edge and on the rock, everything strapped on clear of its face.

## Not done

- The rock is made for the works, not picked from the system's own asteroids.
- Nobody lives inside it, and it does not turn for gravity.
- Seen in the cloud's software picture only; the PC's photographs are still to come.
