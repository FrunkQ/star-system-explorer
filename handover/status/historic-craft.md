# Status: historic spacecraft and rockets in 3D (track HC)

Owner thread: "Build historic spacecraft in 3D" (Opus). Asked by Alex 29 Nov 2026 02:26 to 02:35 UTC: every historic craft in the Sol today pack built from the ship builder's parts so it looks close to reality; the ISS seen growing from its modules; "Have every rocket playable" (answered "Great" to the plan). Textures are allowed if few, small and shared; paint does most of the look (Alex 02:31). Unflown real design studies (Sea Dragon) should come in as parts the same way as flown rockets.

Historic parts and builds live in the pack data (`store-packs/sol-today/`), not in `packs/base-parts`. The builder thread ("Build the 3D ship builder from the mock-up") owns the builder; HC1 only adds joins to `placeBuild`, `buildPieces`, `freePoints` and the shapes, with its agreement (29 Nov 02:29).

| Package | State | Log |
|---|---|---|
| HC1 the joins real craft need: a part at a side port with its axis turned to the port's facing, nose to nose (`flip`), parts on turned parts following their axes, many-sided bodies (`sides`), wings (kind `wing`, `taper`, `sweep_m`); plans and model draw bodies across the ship | in review | packages/HC1-joins.md |
| HC2 the ISS assembly list: 49 elements (modules, truss, arrays, radiators) with the day each joined, the port it took and where it moved, written by `scripts/spaceflight/build_iss_assembly.py` into `store-packs/sol-today/builds/`; `assemblyAt` gives the station on any day; the builder offers it under "From the history of spaceflight" with a slider through the days it changed, when Sol today is in the campaign. Pack version 0.2.0, not uploaded | in review | packages/HC2-iss.md |
| HC3 family builds for crewed, cargo and station craft (770 flights, 69 catalogue vehicle types) | not started | |
| HC4 every launcher from the catalogue's stage and engine tables (429 variants), famous ones hand-checked (N1, Saturn V and IB, R-7 family, Proton, Energia, Ariane, Atlas, Titan, Delta, Long March, H-II, Falcon Heavy, SLS, Starship) | in review: 565 variants from GCAT stages and engines; Shuttle orbiter waits on HC3, deep-space launches on GCAT launch.tsv | packages/HC4-rockets.md |
| HC5 automatic probe builds from the catalogue's shape phrase and sizes (462 departed craft), about 25 hand builds | not started | |
| HC6 Mir and Tiangong assembly like the ISS | not started | |
| HC8 docking ports as construct facts with position and facing (`port.<id>.at_m`, `.facing`, `.part`), written when a build is kept; the ISS's from its assembly on the day; kernel `port_frame` | in review | packages/HC8-port-facts.md |
| HC9 rockets and the ISS weighed (`mass_in`: engines inside their stage, arrays inside their truss; fairing mass by area; ISS launch masses); the Shuttle orbiter on its tank with wings, fin and main engines (hand stacks); launch counts from GCAT launch.tsv when present | done locally, next PR | packages/HC9-masses-shuttle.md |
| HC7 a few small shared textures (tiles, foil, cells, panel lines) and paint schemes | not started | |
