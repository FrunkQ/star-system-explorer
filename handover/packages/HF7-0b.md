# HF7.0b: water from formation

Track HF (heat flow), owner thread "Fix low heat flow in worlds". Design: `handover/design/SSE4-mantle-water-design.md` section 8B (accepted by Alex 28 Nov 2026, 13:17 UTC: "is there any reason we dont have water from formation... fix upstream if needed"). Status: `handover/status/heat-flow.md`.

## What changed

- **A new Rust block `sse.formation.mantle_water`** (`crates/sse-atoms/src/water.rs`, listed in `ND3b-rust-atoms.txt`: a sum over the ocean's freezing, each step balanced by halving).
  - The magma ocean freezes from the bottom up in 32 equal mass steps (param `steps`).
  - At each step the melt left is in balance with the air's steam by x = x_ref (p / p_ref)^b (Lebrun et al. 2013 after Carroll and Holloway 1994), p = the air's water times gravity over the area.
  - The rock frozen in the step keeps (D + φ_t) x of it: mineral partition D plus trapped melt φ_t (Elkins-Tanton 2008).
  - Inside the runaway limit (Hamano et al. 2013) the air's water escapes at every step, and what the last melt holds goes with it.
  - Water is conserved, and a test checks it.
- **Reference sheet** (`scripts/melt_rows.py`, mantle-rock melt rows): `water_partition` 0.01, `trapped_share` 0.01, `water_solubility` {a 6.8e-8, b 0.7, p in Pa}. Every value is unverified until the paper search (1 Dec 2026).
- **A sheet-row door** in `sse-physics` (`row`, `row_number`): a row of the sheet in force, falling back to the shipped base sheet.
- **Formation** (`crates/sse-formation/src/early.rs`) runs the block for every world. It publishes `interior.mantle_water` (kg, a new hand-off kind; 19 kinds now) and `WorldStart.mantle_water_kg`. The surface water is what the block leaves in the air.
  - `MANTLE_RETAINED` 0.3 now holds back CO2 only (fudge row updated).
  - `composition.rs` still uses it to work a catalogued world's water back from its oceans. That moves with HF7.1, which gives catalogued worlds a mantle amount.
  - Worlds built from facts (`start_of` in sse-surface) carry 0 mantle water until HF7.1.
- Nothing reads `interior.mantle_water` yet. The thermal history takes it in HF7.1.

## Numbers (Sun, 0.1 percent water by mass)

| World | Mantle keeps | Mantle water | Air water |
|---|---|---|---|
| Earth | 5.9 percent | 0.25 oceans | 4.01 oceans (was 2.99) |
| Venus (escapes) | 2.8 percent | 0.10 oceans | 0 |
| Mars | 3.7 percent | 0.02 oceans | 0.44 oceans |

Venus keeps the least, as Alex expected. Earth's surface water moves from 2.99 to 4.01 oceans, inside its guarded 2.0 to 4.5.

## Honest state

- Every world keeps far less than the typed 0.3. The HF7.0 scratch check (old creep law, rule A) had Mars with no field at a start share of 0.3. HF7.1 replaces the dry factor 100 with a creep law that reads the water amount, so that scan does not predict HF7.1. But Mars's field is the guard to watch when HF7.1 runs. If it fails, I stop and report; I don't tune D or φ_t.
- φ_t 0.01 is the low end of Elkins-Tanton's trapped melt range. It is a cited value, not a tuned one.

## Goldens

- `tests/golden/formation-early.json` re-blessed on purpose: the new hand-off fact `interior.mantle_water` and `mantle_water_kg` on each world; surface water, and the outgas mix it sets, from the block.
