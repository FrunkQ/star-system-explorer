# HC4: every rocket flown, from its real stages

Thread "Build historic spacecraft in 3D", 29 Nov 2026. Alex: "Have every rocket playable. Do we have the N1?" (02:33), "Great" to importing every launcher (02:35).

## What changed
- `scripts/spaceflight/build_rockets.py <gcat dir>` reads GCAT's `lv.tsv`, `lvs.tsv`, `stages.tsv` and `engines.tsv` (fetched on Alex's PC, since planet4589.org is blocked from cloud sessions; copies in project files `gcat-tables/`) and writes `store-packs/sol-today/builds/rockets.json`: 565 rocket variants that have stage data (every variant in the pack's launch list, plus the rest of the family), 721 stage parts and 465 engine parts. Each stage keeps GCAT's length, diameter, launch and dry mass; each engine its thrust and Isp (exhaust speed = Isp × g0 from the master data sheet). Credit: GCAT, Jonathan C. McDowell, CC BY 4.0.
- Hand shapes in the script: the N-1's three tapered blocks, the R-7 family's long strap-on cones, a plain cone for other strap-ons, an interstage cone where a stage is narrower than the one below. A stage used both as core and strap-on gets a separate `-strap-on` part so the cone goes only on the strap-on.
- `packages/renderer/src/rockets.ts`: `rocketRecipe(rocket)` stacks the core stages, puts each stage's engines in rings under it (`engineRing` fits n bells in rings from the edge inwards without overlap), clips strap-ons round the first stage's hull with level bottoms, and puts a fairing on top. Ring offsets use the new `ring_m` on a part (placed off the axis at its clock angle).
- Stage shapes follow a profile when the part has one, and the bands sit on the profile (`builder-shapes.ts`).
- The builder lists "Every rocket flown (565)" in Example ships with a word search, most launched first; a rocket opens as its stages and engines, and its parts join the parts list only while the build uses them (so the list stays at about 110, not 1,284).
- `pack.json`: `builds.parts` and `builds.rockets` name `builds/rockets.json`.

## Checks
- `packages/renderer/test/rockets.test.ts`: every rocket lays out with every part found and nothing floating; the N1 has 30, 8 and 4 engines and stands 70 to 110 m; the Soyuz strap-ons end level with the core; rings of bells never overlap; the fairing sits on the top stage.
- In the app (bundled Sol today 0.2.0 added to the Solar System): N-1 and Soyuz-FG open with no page errors. Screens: `sse4/handover-screens/HC4-screens/`.

## Known gaps
- The Shuttle stacks its orbiter as a stage; it needs the orbiter build (HC3) riding on the tank's side.
- Launch counts come from the pack's launch list, which leaves out deep-space launches, so SLS is missing and the Saturn V shows 3. GCAT `launch.tsv` would fix it (fetch through the PC again).
- Engines have no mass yet, so delta-v says "needs part masses". Paint is plain (HC7). All figures unverified until the 1 Dec paper search.
- `scripts/citations.py` warns about five rocket names that read like an author and a year (Conestoga 1620, Delta 1604, 1900, 1910, 1914). They are model numbers, not papers: do not `--add` them. A warning only; the check passes.
