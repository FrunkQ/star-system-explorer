# HC2: the ISS, built piece by piece

Thread "Build historic spacecraft in 3D", 29 Nov 2026. Alex: "can you see the ISS grow from its modules?"

## What changed
- `store-packs/sol-today/builds/parts.json`: 36 historic parts (ISS modules, nodes, adapters, truss segments, arrays, radiators) at the size they flew, as plain shapes; ports where the modules have them. Sizes from NASA, ESA, JAXA and Roscosmos pages, each part naming its source; all marked unverified until the 1 Dec paper search. No masses yet: the builder says "needs part masses".
- `store-packs/sol-today/builds/iss.json` (`sse.assembly/1`): 49 elements, each with the day it joined, what it joined and at which port, every later move (PMA-2, PMA-3, P6, Harmony, Cupola, the Kibo logistics module, Leonardo, the P6 arrays) and the day it left (Pirs). Frame: x forward, y starboard, z zenith. Both files are written by `scripts/spaceflight/build_iss_assembly.py`; edit there.
- `packages/renderer/src/assembly.ts`: `assemblyAt(assembly, day)` is the build of everything there that day, carriers first; `assemblySteps` lists the days it changed; `heldBuilds(stack)` collects the parts and assemblies packs hold under `provides.other.builds`. One mechanism for any station (Mir and Tiangong next).
- The builder joins held parts to the palette, lists assemblies under "From the history of spaceflight" in Example ships, and when one is open shows "<station> on" with a slider through the days it changed and what changed that day.
- `store-packs/sol-today/pack.json`: `builds/` held, `builds` named, version 0.2.0 (needs a new upload on Explorers by Alex).

## Checks
- `packages/renderer/test/assembly.test.ts`: the station grows and pieces move and leave on their days; on every one of the days it changed, every piece finds its part and port, no two share a port or an end, nothing floats; today's ISS is about 100 m across the truss with the modules in the real order and the labs on the right sides; a bundled pack hands its builds over.
- Picture outside the app (the builder's own shapes, three.js, swiftshader): `sse4/handover-screens/HC2-screens/iss-grows-six-days.png`.

## Estimated, to check
- PMA-3's moves before 2017, Bishop's port, the radiators drawn deployed from the day their truss arrived, Zarya's arrays never retracted, the Zvezda and Nauka profiles. iROSA arrays (2021 on), Canadarm2, Dextre, AMS-02, external platforms and visiting craft are not in yet.
