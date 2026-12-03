# HF4c.1: each world is heated by its own tidal response

Track HF (heat flow), owner thread "Fix low heat flow in worlds". Design: `handover/design/SSE4-melt-and-heat-design.md` sections 4.1 and 4.2(a), section 9's HF4c.1. It lands with HF6.2 (`HF6-2.md`) in one PR. Status: `handover/status/heat-flow.md`.

## What changed

- **The thermal history reads each world's own tidal response** (`crates/sse-surface/src/core.rs`). At every mantle sum, including each halving of the implicit step, it works out Im k2 from block `sse.tides.andrade_response`. The world is taken as a uniform Andrade body of the mantle's rock at its viscosity at that moment, the viscosity already softened by water and melt. The heat that gives goes into the mantle. Hotter rock is softer and takes more heat, and the implicit step solves for that rather than stepping it.
- **What heats the world, and what it carries:**
  - The tide's strength over time, per unit of Im k2, is the new `TideLoad`. A lone moon's tide fades as its orbit rounds off (HF6.2).
  - A measured heat (Io, Enceladus) still heats the world. Its own response is worked out and published beside it.
  - Each step carries `im_k2` and `tidal_own`.
- **What reads it:**
  - The envelope's `tidal_w_m2` is now the history's tidal heat at the world's age, and that is what plumes, ice and the rest read.
  - The tide budget's `heat_w` and `model_heat_w` are replaced by the moon's own figures.
  - Worlds with no thermal history keep the shared k2/Q.
- **A tide too weak to matter is not worked:** planets round their star, and far moons (`TIDE_LOAD_FLOOR_W_M2`, 1e-6 W/m² at the most).

## Catalogued Sol, now

| Moon | Tidal heat | Own Im k2 | Before (shared k2/Q) |
|---|---|---|---|
| Io | 2.24 W/m² measured; its own response gives 0.046 | 3.3e-4 | 0.45 W/m² model |
| Europa | 0.0024 W/m² | 1.8e-4 | |
| Mimas | about 0 (cold, stiff) | 7.5e-52 | 161 GW |
| Enceladus | 15.8 GW measured; its own response gives 44 kW | 3.3e-8 | 4.1 GW model |
| Titan | 7.6 GW | 2.6e-4 | 89 GW |
| Moon | 0.45 GW | 4.6e-4 (measured k2/Q about 6e-4) | 2.9 GW |

**Mimas no longer outheats Enceladus.** The Moon's own response lands near its measured k2/Q (k2 0.024, Q 38 from lunar laser ranging), and nothing was fitted to get there.

## Honest state

- **Icy moons are rock all through** in this response. A uniform body cannot let a liquid core or an ocean flex the shell, so Enceladus's own figure is tiny and Europa's is low. That needs the layered response (HF4c.2) and ice shells (HF4d).
- **The regime classifier still reads the shared k2/Q**, because the history reads the regimes (fudge row `hf4c-classifier-shared-response`).
- **The tide budget's rounding times and set shares still use the shared response** (fudge row `hf4c-budget-shared-response`).
- **Io's own response gives a fiftieth of its measured heat**, as the design expected for a uniform body (section 4.3).

## Tests

- `tides_tests::each_world_is_heated_by_its_own_tidal_response` checks three things:
  - Mimas's heat is under 1 GW and under Enceladus's.
  - The Moon's own Im k2 is between 2e-4 and 2e-3.
  - Io keeps its measured 2.24 W/m², and its own figure is below that.

  It was seen red without the change, with Mimas at 1.6e11 W.
- The Earth, Mars and Venus guards (`core_tests`) pass unchanged.

## Goldens (changed on purpose)

- `tests/golden/surface.json`: tidal heat now comes from each world's own response, and close-in tides under the cost cut read 0.
- `tests/golden/contract.jsonl`: the four core lines (two `formation_ran`, `system_resolved`, `surface_surveyed` twice) move for the same reason.
