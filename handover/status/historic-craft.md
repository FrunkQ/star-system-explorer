# Status: historic spacecraft and rockets in 3D (track HC)

Owner thread: "Build historic spacecraft in 3D" (Opus). Asked by Alex 29 Nov 2026 02:26 to 02:35 UTC: every historic craft in the Sol today pack built from the ship builder's parts so it looks close to reality; the ISS seen growing from its modules; "Have every rocket playable" (answered "Great" to the plan). Textures are allowed if few, small and shared; paint does most of the look (Alex 02:31). Unflown real design studies (Sea Dragon) should come in as parts the same way as flown rockets.

**Paused 29 Nov 2026 (Alex agreed the systems audit, `handover/status/systems-audit-2026-11-29.md`): no new craft content (visiting ships, hand builds, HC3, HC5, HC6, HC7) until the shared systems are settled.** What is here is pictures and weights of builds; nothing flies (see "What it rests on").

Historic parts and builds live in the pack data (`store-packs/sol-today/`), not in `packs/base-parts`. The builder thread ("Build the 3D ship builder from the mock-up") owns the builder; HC1 only adds joins to `placeBuild`, `buildPieces`, `freePoints` and the shapes, with its agreement (29 Nov 02:29).

| Package | State (checked against the code, 29 Nov 2026) | Log |
|---|---|---|
| HC1 joins real craft need: a part at a side port with its axis turned to the port's facing (`place: "port"`, `point`), nose to nose (`flip`), lying across a port (`across`), off-axis engines (`ring_m`), parts on turned parts following their axes, many-sided bodies (`sides`), wings (kind `wing`, `taper`, `sweep_m`); plans and model draw bodies across the ship | PR 764 | packages/HC1-joins.md |
| HC2 the ISS assembly (`sse.assembly/1`): 54 elements on 40 parts (modules, truss, arrays, radiators, robot arms), each with the day it joined, its port and its moves, from `scripts/spaceflight/build_iss_assembly.py`; `assemblyAt` and `assemblySteps`; the builder's "From the history of spaceflight" with a slider through the days it changed. Sol today 0.2.0 prepared, not uploaded (Alex uploads) | PR 764 | packages/HC2-iss.md |
| HC4 rockets from GCAT's stage and engine tables: 565 variants (every launcher in the pack's launch list), `rocketRecipe`, the builder's "Every rocket flown" with a search. Hand-checked so far: the N-1's tapered blocks, R-7 strap-on cones, the Shuttle (HC9). Not yet hand-checked: Saturn IB, Proton, Energia, Ariane, Atlas, Titan, Delta, Long March, H-II, Falcon Heavy, Starship. SLS and other deep-space-only launchers are missing until GCAT `launch.tsv` is fetched (the script already reads it when present) | PR 764 | packages/HC4-rockets.md |
| HC8 docking ports as construct facts (`port.<id>.place`, `.size_m`, `.lines`, `.at_m`, `.facing`, `.part`); `portFacts(recipe, placed)`; "Keep with the ship" writes them with the build; kernel `port_frame` reads them. The ISS's ports on a day are worked out by `portFacts` over `assemblyAt`, but no ISS construct in a campaign receives them yet (nothing writes the assembly into the kernel) | PR 764 | packages/HC8-port-facts.md |
| HC9 weights and the Shuttle: `mass_in` (engines inside their stage's GCAT dry mass, arrays inside their truss); fairing mass by area; ISS launch masses (about 310 t of elements); 500 of 565 rockets have every mass known; the Shuttle orbiter rides on its tank with wings, fin and main engines; robot arms on the ISS | next PR after 764 | packages/HC9-masses-shuttle.md |
| HC3 crewed, cargo and station craft families (Soyuz, Progress, Dragon, Cygnus, HTV, ATV, Apollo, Vostok, Shenzhou...) | paused before starting | |
| HC5 probes from GCAT's shape phrase, about 25 hand builds | paused before starting | |
| HC6 Mir and Tiangong assemblies (same mechanism as the ISS) | paused before starting | |
| HC7 a few small shared textures and paint schemes | paused before starting | |
| Visiting ships at the ISS on their dates | paused before starting: needs HC3 builds and a docking list (port and date per visit); the GCAT tables in hand have none | |

## What it rests on (not this track's to build)
- **Delta-v** shown for a rocket is the builder's whole-ship figure, every stage burning as one. Real staging (drop a stage, its mass and propellant gone) is **CM5**; until then a Saturn V's 7.7 km/s is not a staged figure.
- **Budgets across mounts (CM3)**: a rocket or station is one build, not constructs mounted together. When CM3 lands, `rocketRecipe` stages and `assemblyAt` elements should become constructs with mounts (each stage its own construct, the ISS's modules mounted at their ports), and `mass_in` should map onto "inside its carrier's mass".
- **Travel (CM6, flight track TV1, TV3, TV10, TV14)**: nothing here moves on the clock. Ascent of these rockets, the ISS in orbit, and visiting craft arriving need `flight_track` / positions on a course and `can_fly`.
- **Docking (flight track)**: the port facts give where and which way; a docking that reads them with both ships' attitudes (reach, alignment) is not built.
- **Kernel writing of the ISS**: for its ports to be docking targets in a campaign, the assembly on the day has to be written onto the ISS construct (RS4 join events or a pack step); not built.

## Resuming
Order when the audit clears it: HC3 (crewed and cargo families, which visiting ships need), then visiting ships with a docking list, then HC6, HC5, HC7. Fetch GCAT `launch.tsv` through Alex's PC (planet4589.org is blocked from cloud sessions) and rerun `build_rockets.py` for SLS and true launch counts. Hand-check the remaining famous rockets.
