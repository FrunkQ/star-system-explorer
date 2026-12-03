# Status: Plasma and radiation onto moons

Owner thread: "Build the plasma ledger for moons" (opened 1 Dec 2026 by the coordinator). Covers: PL, the plasma ledger per magnetosphere and the energy and material it brings onto moons. Design: `design/SSE4-magnetospheric-plasma-design.md`, ACCEPTED by Alex 1 Dec 2026 22:34 UTC ("agree with all": factor of three is close enough; misses show the physics value with the fault told, measured table only as a listed fallback; the factor-of-two hot-ion rule is a cited fudge row; PQ10c waits for PL2).

Only the owner thread edits this file. One row per package: update it in the same pull request as the package. Logs are in `handover/packages/`.

| Package | State | Log |
|---|---|---|
| PL0 measure only: the belt's electron energy onto each large moon of Jupiter and Saturn by band (20 keV to 100 MeV), all incident and the share left in the top 0.5 kg/m², beside Cooper et al. 2001 Table II | done (PR 911); finding: the belt is about 4 times short at Europa in all incident energy, not 30; most of the "30" is comparing energy kept in the top 0.5 kg/m² with all energy arriving; Callisto sits just outside the belt; Saturn's inner moons flat and uncertain | packages/PL0.md |
| PL1 supply side: gas in, pickup, ionised share, disc mass and rotation energy; `plasma_source_kg_s` worked out, not typed; the belt kept below its limit by moons (gates by radial diffusion) and gas | done (PR 923). Jupiter and Saturn's discs inside a factor of three; Saturn's inner moons about 7.5 times over (no Saturn diffusion row that works; told). Supply typed for Io and Enceladus until 4.1a; runs before HF6 by the coordinator's call | packages/PL1.md |
| PL1b stripped supply (design 4.1a): a moon's air stripped by the disc, closed in one step | deferred until after PL2: at gain one Io's rate scales as the torus volume to the power −1.5, and the kernel has no derived torus thickness yet; the form checks (about 700 kg/s against 1 t/s) | |
| PL2 hot ions and energy onto moons by face (design 4.5 to 4.9); Saturn's belt gate from offset drift shells | built, in review. Hot ions within 1.4 of Cooper at Europa, Ganymede and Callisto; electrons by face with the drift crossover; Ganymede's shield; cold ions onto trailing faces for PQ10c (`FieldRead.moon_ground`). Saturn's offset drift shells not done (still told) | packages/PL2.md |
| PL3 readers: sputtered air, ions in ship dose, aurora power, magnetosphere size, torus glow | after PL2; can go to each reader's thread | |
