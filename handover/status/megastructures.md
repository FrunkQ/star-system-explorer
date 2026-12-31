# Status: Megastructures, cities and terraforming gear as built things (track MG)

Owner thread: "Design megastructures and built things" (Fable, design only, opened 29 Nov 2026). Design: `handover/design/SSE4-megastructures-design.md`. Mock-up: https://claude.ai/artifact/8zgdUqSFeaVMx5k1GxP1Hu (copy in project files `sse4/handover-screens/MG-mockup/`).

Only the owner thread edits this file. Index and standing rules: `handover/START-HERE.md`.

**ACCEPTED by Alex, 29 Nov 2026 19:24 UTC** ("Yes to all"; rulings in the design's section 16A and `handover/decisions/`). The section 10 rules are standing rules in `design/SSE4-build-plan.md` section 1. MG1 is built (below); the rest is not.

The one idea: anything built that changes the physics round it (a swarm, a city, a greenhouse-gas factory, a sunshade, a ship) is a construct carrying optional physics components; each component is a flow on a `built.*` hook writing into one shared door. "Megastructure" is a label read off the effects.

Constraints on other tracks, even before anything is built (design section 10): one light door for starlight at a place (no new code divides a luminosity by 4πd² itself); shade keeps occulter kinds geometric; big structures' mass comes by dated transfers from named bodies; stars accept dated mass changes; a world's air is a per-gas reservoir with dated sources and sinks and the climate's heat terms are named sums; orbits and star paths accept dated pushes; a host is anything with mass; hooks discoverable per record (needs ER3); new surface and climate code takes the ground's shape as an input.

| Package | State |
|---|---|
| LD1 the light door | accepted; being built by the thread "Build one shared light door" |
| WF1, WF2 Wireframe looks (Lines, Vector, Flat, Flat lit) as one universal choice | accepted; WF1 can start now, needs a renderer owner |
| MG1 SSE3's eleven and a sunshade, their physics chains, docks, saves | built, thread "Bring SSE3's megastructures into SSE4"; log `packages/MG1.md` |
| Stellar engines that move their star; hulls and ports up close | being built by their own threads on MG1 |
| MG16 planned ground on ringworlds, spun spheres and Birch planets | built, same thread; log `packages/MG16-planned-ground.md`. Standing on it is MG14, 4.1 |
| SV5 what players are told instead; a placed structure is the GM's alone | built; log `packages/SV5-told-instead.md` |
| MG1b how such a star looks from other systems, and "appears as" | built; log `packages/MG1b-star-from-afar.md` |
| MG2 to MG13 | accepted; what MG1 did not cover, late stage 5 as the build plan places megastructures |
| MG7b star lifting, MG14 inside-out ground, MG15 ruins | accepted for 4.1 |

## Asks of other tracks (rulings 4 and 6; each owner adds the row to its own status file)

| Ask | Owner | What |
|---|---|---|
| Air as a per-gas inventory | the atmosphere owner's next package (today the air box is the kernel's L2 work and the climate is "Build shared climate and weather") | each world's air kept per gas with dated sources and sinks, the forcing from the climate's own radiative blocks; never a "terraformed" flag. Same structure serves eruptions, comet water and escape |
| Heat terms as named sums | "Build shared climate and weather" | `Conditions::internal_flux_w_m2` becomes a sum of named terms (interior, tides, built heat) shown by name in the climate's why and the Energy flow view |
| ER3 owner | kernel thread, after the core lane frees | blocks and flows load from the stack and hooks are discoverable per record, so a pack can add a `built.*` component (design 10.7) |
| Shade occulters stay geometric | shade thread | SH5 is one occulter kind (panel band, sheet) and one row in `shade_of` reading forms |
| Dated pushes on described orbits | galaxy track (kernel) | exotic objects 15.9 widened from star paths to body orbits (MG6) |
