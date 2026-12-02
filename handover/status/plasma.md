# Status: Plasma and radiation onto moons

Owner thread: "Build the plasma ledger for moons" (opened 1 Dec 2026 by the coordinator). Covers: PL, the plasma ledger per magnetosphere and the energy and material it brings onto moons. Design: `design/SSE4-magnetospheric-plasma-design.md`, ACCEPTED by Alex 1 Dec 2026 22:34 UTC ("agree with all": factor of three is close enough; misses show the physics value with the fault told, measured table only as a listed fallback; the factor-of-two hot-ion rule is a cited fudge row; PQ10c waits for PL2).

Only the owner thread edits this file. One row per package: update it in the same pull request as the package. Logs are in `handover/packages/`.

| Package | State | Log |
|---|---|---|
| PL0 measure only: the belt's electron energy onto each large moon of Jupiter and Saturn by band (20 keV to 100 MeV), all incident and the share left in the top 0.5 kg/m², beside Cooper et al. 2001 Table II | done (this PR); finding: the belt is about 4 times short at Europa in all incident energy, not 30; most of the "30" is comparing energy kept in the top 0.5 kg/m² with all energy arriving; Callisto sits just outside the belt; Saturn's inner moons flat and uncertain | packages/PL0.md |
| PL1 supply side: gas in, pickup, ionised share, disc mass and rotation energy; `plasma_source_kg_s` worked out, not typed | next; waits on the heat thread's HF6 (plume from Enceladus, not Mimas) | |
| PL2 hot ions and energy onto moons by face (design 4.5 to 4.9), belt extension of 4.8 | after PL1; PQ10c (dirty ice) waits on it | |
| PL3 readers: sputtered air, ions in ship dose, aurora power, magnetosphere size, torus glow | after PL2; can go to each reader's thread | |
