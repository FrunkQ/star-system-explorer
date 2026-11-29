# HC9: rockets and the ISS weighed, the Shuttle's orbiter on its tank

Thread "Build historic spacecraft in 3D", 29 Nov 2026, after the coordinator's list of what was not right yet.

## What changed
- `BuiltPart.mass_in` (renderer `ship-build.ts`): a placed part whose mass is already inside another placed part's figure. `buildTotals` says "inside X's dry mass, which counts it, so not counted again" and does not add it (only when X has a mass). Agreed with the builder thread.
- Rockets (`rockets.ts`, `scripts/spaceflight/build_rockets.py`): every engine is placed with `mass_in` its stage, because GCAT weighs a stage with its engines. The fairing's mass follows its outer area (area law), from Falcon 9's fairing (about 1,900 kg over 13.1 m by 5.2 m, unverified). 500 of 565 rockets now have every mass known, so delta-v shows; the rest lack a GCAT stage dry mass (DF-21, Hyperbola-1, Kuaizhou and a few others) and say so.
- Hand stacks (`HAND_STACK` in the script) for what GCAT's stage list cannot say: the Space Shuttle's orbiter rides on the external tank's side (`ride`), carries the three main engines GCAT books on the tank plus its two OMS engines (`engines`), and has wings and a fin (`extras`, new parts `lv-orbiter-wing`, `lv-orbiter-fin`, mass inside the orbiter's 80 t). Hand profiles for the tank's ogive nose and the orbiter's fuselage.
- Launch counts come from GCAT's `launch.tsv` when it sits beside the tables (every orbital and deep-space launch); otherwise from the pack's catalogue, which leaves deep-space launches out. launch.tsv was asked for through Alex's PC; until it is fetched, SLS stays missing.
- ISS (`scripts/spaceflight/build_iss_assembly.py`): each module and truss segment has its launch mass (agency element pages, unverified). Arrays and radiators are inside the truss or module that carried them up (`mass_in` on their placements).

## Checks
- `rockets.test.ts`: the Shuttle's orbiter is on top of the tank, belly to it; the tank has no engines; the orbiter has 3 SSMEs and 2 OMS engines; wings and fin weighed inside it; two boosters. Saturn V: every mass known, the stages' GCAT dry masses summed with engines not counted twice, about 2,900 t at launch. A wider fairing weighs more.
- `assembly.test.ts`: today's ISS has every piece weighed, about 300 t of elements as launched (the real station is about 420 t with racks, supplies and visitors), arrays inside their truss.
- In the app: Space Shuttle 2,038 t at launch, thrust to weight 1.50, 5.93 km/s; Saturn V 2,897 t. Screens in project files `sse4/handover-screens/HC9-screens/`.

## Not done
- Visiting craft at the ISS and robot arms (next), crewed and cargo craft families (HC3), deep-space launchers until launch.tsv is fetched.
- Delta-v is the builder's whole-ship figure; staging is CM5 (not built).
