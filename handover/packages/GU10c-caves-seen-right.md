# GU10c Today's caves seen right (2 Jan 2027)

Thread "Make caves worth exploring". Alex, 2 Jan: "I still haven't seen a cave, so I don't quite know what to expect."
Going into one on Earth and one on the Moon showed seven faults. All are in the drawing; no kernel change, no golden moves.

| Seen | Cause | Mended in |
|---|---|---|
| Half of a wide pit still roofed, in sunlit strips from inside | the ground's list of which holes reach each grid cell was full (512 × 512 entries) for a pit 180 m wide, and the cells left over kept their ground | `gpu-ground.ts` `holeGridOf`: cells with the same holes share one entry |
| A missing wall where an open pit meets its roofed end, grass or strips seen through it | at the tip the cut has no width, so left and right could not be told apart and the left wall faced away | `ground-solids.ts` `sweepOpen`: read at the slice's wider end |
| Limestone caves green | the rock took the ground's colour, plants and all | `surface-patch.ts` `rockColour`, `rock` kept in the patch |
| No cave ever dark, a lamp with no effect | the daylight deep inside never fell below 2% | `DARKEST` (fudge row GU10-cave-daylight) |
| A lamp-lit passage still black under cloud | the meter read the cloud deck through the roof, and its exposure for it | `ground-air.ts`, `deckExposed` in `Surface.svelte` |
| Blue haze along a passage | daylit air and weather drawn between the eye and the rock | `gpu-surface.ts` `throughAir`, only while the eye is under a roof (`roofed`) |
| A cave with no air outside exposed for the sunlit ground over it | that path had no cave meter | `airlessCaveExposure` |

A hand lamp now comes on by itself on the way into a cave and goes off on the way out, unless it was already on.

Pictures: project files `sse4/handover-screens/CAVE-screens/mended/`, drawn by WebGL2 in software.

Owed: True on a real graphics card; the ground's rims seen as pale dots through a big tube's roof (hairline cracks).
