# HF4c.1b and HF4c.2: geysers where the tidal heat is, and ice shells that flex

Track HF (heat flow), owner thread "Fix low heat flow in worlds". Follows HF4c.1 (`HF4c-1.md`, PR 945). Status: `handover/status/heat-flow.md`. One PR carries both packages.

## HF4c.1b: the regime timeline reads each world's own tidal heat

- After the thermal history the classifier runs again, reading the history's tidal heat by date (`Ctx::tidal_steps`) instead of the shared k2/Q. Its timeline, events and regime are what the envelope carries; plumes and shells read its heat flow. The history keeps the first pass's lids (fudge row `hf4c-classifier-shared-response` rewritten).
- Why the geysers were on Mimas: HF4c.1 had cut Mimas's tidal heat to almost nothing, but the timeline still gave it 0.33 W/m2 from the shared response. Now 0.0003 W/m2, plumes none (were 1.00). Enceladus keeps 0.82.
- Gate `tides_tests::geysers_rise_where_the_tidal_heat_is` was seen red without the change (Mimas plumes 1.00).

## HF4c.2: an ice shell over an ocean flexes as a membrane

- **Block `sse.tides.ice_shell_response`** (`scripts/build-tide-orbit-blocks.py`, reach golden added). Beuthe 2015 membrane over a rigid interior: a conductive shell `d = k Tm ln(Tm/Ts)/q`, a soft Maxwell base of linearised-Arrhenius thickness `l = k Tm^2 R/(Ea q)`, depth integrals of the complex rigidity in closed form, `(1+Lambda) h2 = 1 + k2`. Gives Im k2, Re k2, shell and soft-layer thickness. Europa at 0.02 W/m2: Im k2 7.3e-4, shell 32 km, soft base 1.2 km (Hussmann 2002: about 30 km).
- **Ice inputs are data**: surface-ice rows rigidity 3.5 GPa, Poisson 0.33, viscosity at melting 1e14 Pa s, activation 59.4 kJ/mol (Goldsby and Kohlstedt 2001; Tobie 2003), in `scripts/melt_rows.py` to base-reference. New kind `interior.poisson_ratio`.
- **Wiring** (`crates/sse-surface/src/core.rs`): each step solves the shell's own heat self-consistently (the shell's heat thins the shell, which changes its flexing; log-halving solve, at most 60 iterations). The ocean fraction (`ocean_under_ice`, shared with plumes) moves load off the rock mantle. Steps record `ocean` and `shell_heat`. A measured tidal heat is split between shell and rock by the ocean fraction unless the catalogue says where it is made: Enceladus's is in its porous rock core (`interior.heat_flow_rock_share` 1.0, Choblet 2017).
- **Cost**: catalogued Sol, 38 worlds, release build: 0.85 and 0.88 s with shells, 0.88 and 0.78 s without. Noise. A quick sum per step, kept in the history.
- **Renewal reads the shell's own heat** (coordinator ruling): quantity `shell_renewal`, the shell's heat against what comes up from below, `x^4/(1+x^4)` with `x = shell/(q - shell)`; the ice-shell regime needs 0.5 (the balance point; fudge row `hf4c-shell-renewal-balance`). Tobie 2003, Sotin 2002: tidally heated plumes in the shell make chaos. The 15 km crack-through stays for plumes only. The resurfacing rate's `q_ref` for ice shells re-anchored from 0.06 to 0.02 W/m2 (Europa's measured-class flow; row 0110 updated). Chaos (landform activity `heat-now`) is no longer laid down on fossil regimes.
- **Vents recast on their cause** (coordinator ruling, Vance et al. 2007): vents where an ocean sits on rock that still makes heat, graded by the rock's own heat, not a switch on total heat flow. `vents_above_w_m2` 0.03 to 0.0 and life reads `q_rock = q (1 - shell share)`; the conductive lid still uses total heat. Row L3-vents (0810) rewritten; the stale "Europa about 0.05" note is gone.

## Catalogued Sol now

| Moon | Shell heat W/m2 | Heat flow W/m2 | Ocean | Regime | Plumes |
|---|---|---|---|---|---|
| Europa | 0.0117 | 0.017 | 0.99 | ice-shell | 0.76 |
| Enceladus | 0 (measured, in rock) | 0.020 | | cold-ice-lid | 0.82 |
| Mimas | about 0 | 0.0003 | | small-body | none |
| Ganymede | 4.7e-5 | 0.0065 | 1.0 | cold-ice-lid | |
| Titan | 0.0008 | | | | |
| Triton | | | 0.49 | cold-ice-lid | |

## Life: which worlds the old 0.03 switch decided, and now

No world changes between alive and dead. Earth alive either way. Mars, Enceladus, Titan, Ganymede, Callisto, Venus and the Moon stay dead. Europa alive either way; its vent guilds go from 0 to 4, because its rock makes heat under an ocean (the old switch read total flow below 0.03 and shut vents off). Both Europa life tests unchanged and passing.

## Honest state

- Ganymede's shell makes almost no heat (no resonance stretch strong enough now); its grooved terrain is an older story (HF4d or a past-resonance history).
- Triton's ocean fraction 0.49 is radiogenic plus the shell's own heat; its capture-era heating is not modelled.
- Titan's shell heat 0.0008 W/m2 is small, as expected under a thick conductive lid.

## Tests

- The four Europa regime tests and two Europa life tests pass on the new rules with no threshold edits.
- `tides_tests` (all), `regimes_tests::icy_moons`, all sse-kernel life tests, the sse-surface suite.

## Goldens (re-blessed on purpose)

- `surface.json`: every envelope changes because core steps now carry `ocean` and `shell_heat`. Ganymede's regime events move 1.5 to 1.49 and 2.5 to 2.50 Gyr (its shell heat shifts the heat flow slightly). Callisto loses its 0.18 Gyr event "to cold-ice-lid": it no longer starts as a renewing ice shell, because renewal reads the shell's own heat and young Callisto's shell made almost none; it is a cold lid from the start, which fits its ancient cratered face.
- `surface-regimes.json`, `surface-cover.json`, `surface-impacts.json`: Europa (chaos from shell heat, landforms 1295 to 1480), Ganymede and Titan change through the same heat.
- `contract.jsonl` (core): formation, resolved-system and survey lines carry the new core step fields.
- New reach golden `tests/golden/reach/G/sse.tides.ice_shell_response.txt`.
