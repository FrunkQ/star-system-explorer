# Status: Megastructures, cities and terraforming gear as built things (track MG)

Owner thread: "Design megastructures and built things" (Fable, design only, opened 29 Nov 2026). Design: `handover/design/SSE4-megastructures-design.md`. Mock-up: https://claude.ai/artifact/8zgdUqSFeaVMx5k1GxP1Hu (copy in project files `sse4/handover-screens/MG-mockup/`).

Only the owner thread edits this file. Index and standing rules: `handover/START-HERE.md`.

**PROPOSED, waiting on Alex's answers** (the design's section 16, fourteen questions). Nothing is built.

The one idea: anything built that changes the physics round it (a swarm, a city, a greenhouse-gas factory, a sunshade, a ship) is a construct carrying optional physics components; each component is a flow on a `built.*` hook writing into one shared door. "Megastructure" is a label read off the effects.

Constraints on other tracks, even before anything is built (design section 10): one light door for starlight at a place (no new code divides a luminosity by 4πd² itself); shade keeps occulter kinds geometric; big structures' mass comes by dated transfers from named bodies; stars accept dated mass changes; a world's air is a per-gas reservoir with dated sources and sinks and the climate's heat terms are named sums; orbits and star paths accept dated pushes; a host is anything with mass; hooks discoverable per record (needs ER3); new surface and climate code takes the ground's shape as an input.

| Package | State |
|---|---|
| LD1 the light door | proposed; can start now; identical results |
| WF1, WF2 Wireframe looks (Lines, Vector, Flat, Flat lit) as one universal choice | proposed; can start now |
| MG1 to MG13 | proposed; late stage 5 as the build plan places megastructures |
| MG7b star lifting, MG14 inside-out ground, MG15 ruins | proposed for 4.1 or later |
