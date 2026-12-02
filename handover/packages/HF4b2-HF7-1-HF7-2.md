# HF4b.2, HF7.1 and HF7.2: melt, mantle water and the core's start heat

Track HF (heat flow), owner thread "Fix low heat flow in worlds". Designs: `handover/design/SSE4-melt-and-heat-design.md` (HF4b.2), `handover/design/SSE4-mantle-water-design.md` (HF7.1). HF7.2 is new on 1 Dec 2026. Status: `handover/status/heat-flow.md`.

These land together because no one of them keeps every guard green on its own. Alex's direction (1 Dec): keep the guards; "fix core heat loss"; "lean into the real science IF PRACTICAL (in a browser)"; carry on as the top physics job.

## What changed

- **HF4b.2, melt in the thermal history** (`crates/sse-surface/src/core.rs`): the melt zone under the lid (Rust block `sse.melt.zone`, listed in `ND3b-rust-atoms.txt`), the supply of melt, melt frozen in place, eruption, and crust that founders back into the mantle. Every joule is accounted for: a new test checks energy over each world's whole life to one part in a million.
- **HF7.1, the mantle's water as an amount.** The typed 100x dry factor and the 1 Gyr degassing e-folding are gone.
  - Creep follows the water: block `sse.melt.water_creep`, exponent 1.2 (Hirth and Kohlstedt 2003).
  - Melting takes water from the mantle. Of what it takes, intrusions and lava keep what they can dissolve at the pressure where they freeze, and the rest goes to the air: block `sse.melt.water_kept` (Lebrun et al. 2013).
  - Plates carry ocean water back into the mantle: block `sse.melt.regassing` (Cowan and Abbot 2014), efficiency 0.10 (Cerpa et al. 2022: 10 to 20 per cent; van Keken et al. 2011: about 9 per cent).
- **HF7.2, the core's start heat and the deep mantle from pressure.** These replace the typed 400 K core superheat and the 100x lower mantle used for every world.
  - Block `sse.core.start_temperature`. A world whose largest merger brought 10 per cent or more of its mass (Kong et al. 2026) had its whole mantle molten, and its core starts 500 K over the liquidus at its top (Zhou et al. 2024). Otherwise the metal last met molten rock at 0.7 of the core-mantle boundary's pressure, on the liquidus, and warmed on its adiabat sinking the rest of the way (Rubie et al. 2015).
  - Formation tracks each world's largest merger share (`violent.rs`) and hands it over as the new fact `early.giant_impact_share` (20 hand-off kinds now). The Body carries it as `giant_impact_share`.
  - Catalogued facts (`scripts/build-base-sol.py`): Earth 0.11 (the Moon-forming impact, Canup and Asphaug 2001). Venus 0.1 is a modelled history after Marchi et al. 2023 and Bussmann et al. 2025, chosen by Alex on 1 Dec ("Yes, cite Marchi 2023 and Bussmann 2025").
  - Block `sse.core.boundary_stiffness`. Rock above the core is as stiff as the upper mantle where the boundary pressure is under 24 GPa, so no bridgmanite forms (Ito and Takahashi 1989; this is Mars). It is 100 x W stiffer in bridgmanite, and 100x where weak post-perovskite sits at the core (Oganov and Ono 2004; W = 100 from Ammann et al. 2010 and Dannberg et al. 2023).
  - The mantle's weight on the core now uses rock that is compressed with depth: density rises linearly from the surface rock's, with the slope set by the mantle's mass. Earth's core-mantle boundary pressure moves from 126 to 142 GPa (PREM 136).
- **Sourced values** (sheet, `scripts/melt_rows.py`): regassing efficiency 0.03 to 0.10, the water creep exponent 1.0 to 1.2, and core conductivity 130 to 75 W/m/K (Pozzo et al. 2022: 75 to 81; Hsieh et al. 2025: about 73).
- **Two limits in the march, found by catalogued Phobos** (a mantle only kilometres deep under a lid as thick):
  - The mantle pays at most the heat it holds above the surface for what its lid's base lost. What it cannot pay never leaves through the surface, so the heat sum still closes.
  - The core loses at most, in one step, the heat it holds above the mantle's base, because the flux dies as the two meet. Without this a small core under soft rock (no bridgmanite) overshoots in one explicit step.
- **The inner core's first freeze balances properly.** When the centre first freezes, its latent heat warms the core back. The old code repeated "freeze, then warm" 12 times, and that can swing between none frozen and the whole core frozen. For a Mars three times heavier it ended with the whole core frozen at almost no warming, and its field died at that moment. The balance now has one root, found by halving. Found when CI's "a heavier Mars keeps a field" checks failed. Those UI checks (`could-be.test.ts`) now expect the lightest Mars with a field today to be up to 3 times heavier (it is 2.2 times), not 2: the core's start heat now comes from how the world formed.
- **Test changed with the physics:** `physics_tests::a_block_edit_in_a_pack_reaches_the_ops_behind_it` checks the wind's 2^(-1/3) shrink of a field-held bubble with the wind edit alone. A rocky world in its system now holds the wind off with its own dynamo, and the fixture's heat edit changes that dynamo's moment. The bit-identical adopt check still uses both edits.
- **Still open:** a core whose melting curve is shallower than its adiabat everywhere (a Mars 4 or more times heavier) freezes through at once. A real core of that kind freezes from the top down as iron snow. That needs its own package.
- **Each world is worked out once** (Alex's "draw once"). `sse_surface::envelope` keeps each world's envelope for the physics in force, keyed by its settings and body, and drops the oldest past 256. An edit to the physics starts afresh. The system read had worked every world out three times. With melt in the history (15 to 40 ms of a world's 80 to 140 ms natively), moving Mars in the browser took 22 s, and the GM walk's 15 s check failed in CI. Now it takes 1.3 s. `envelope_fresh` works a world out without the kept copies; the energy-ledger test uses it.
- **The mantle's implicit step brackets near the present temperature**, as wide as an explicit step would move it, and halves to a thousandth of a kelvin. The flows then close the heat sum exactly, as before. This halves the melt sums per step.
- **Catalogued Sol reads its measured magnetic fields** (`crates/sse-kernel/src/fields.rs`). Reported by the Mercury thin-air thread through the coordinator. The branch matched a spec named "sol", but a catalogued system's spec is named by its address (`u:…/sys:sol`), so it never fired and catalogued Earth read a computed field. It now matches the address as the renderer's aurora does. A new test, `catalogued_sol_reads_its_measured_fields`, was seen red first.
- **Catalogued Mars's core carries its measured light elements**: the new catalogued fact `interior.core_light_fraction`, 0.21 (Irving et al. 2023: a median 20 to 22 wt%), read by `adopt.rs`. Without it the history took the default 0.1, which made Mars's core 8.5 g/cm³ and 1,630 km across (measured about 6.2 and 1,800). That core froze an inner core 4.2 Gyr ago and kept a field to today. The fixture Mars already had 0.3.
- **Test changed with the physics**: `sol_tests::airless_ground_weathers_with_exposure_age`. Mercury's dynamo now runs today, as measured (it used to die early, a told caveat). Weathering reads its field as holding the whole wind off, so only micrometeorites weather Mercury. The test now checks "faster than the Moon" only where the wind reaches the ground, and otherwise checks that the field is the stated reason. Not yet modelled: the cusps that let the wind down, and the stronger micrometeorite rain closer to the Sun.
- **Test changed with the physics**: `tests/ui/heat.e2e.mjs`. The Moon's mantle now makes melt under its lid, so the "held at a melting limit" caveat (`lid-hot`) is correctly not said. The test now checks that it is absent and that the caveats that still apply are shown.
- **Browser check made to wait for the door**: `tests/ui/small-designer.e2e.mjs` pressed the Workshop a fixed 1.5 s after the Solar System's door. The door turns the screen back to the chart once it has entered the catalogue, which takes about 9 to 14 s here (main: 9 to 10 s, same machine), so on CI the door closed the Workshop. The test now waits for the door's "The Solar System, as measured." line. It was seen red locally first.
- **Fudge register**: rows 0030 (the dry factor) and 0040 (the lower mantle and superheat) are rewritten for what replaced them.

## Guards (fixtures, `core_tests`)

| World | Guard | Result |
|---|---|---|
| Earth | field never stops; inner core born 0.5 to 1.5 Gyr ago | passes; inner core born 0.57 Gyr ago |
| Mars | field dies 3.6 to 4.1 Gyr ago; core stays liquid | passes; dies 3.65 Gyr ago |
| Venus | no field now; core not cooling; q_cmb below the adiabat's; dynamo died more than 0.5 Gyr ago | passes; died 0.51 Gyr ago, no inner core |

The thermal history costs 85 to 120 ms per world (native, release build), unchanged in kind from HF4b.1.

## Honest state

- **The margins are thin.** Venus dies 0.51 Gyr ago against a limit of 0.5, and Mars 3.65 against 3.6. Venus is sensitive to W: its field runs today at W = 30 or W = 1000. This is noted in fudge row 0040.
- **Venus's giant impact is a modelled history**, not a measurement.
- **Mercury's field** dies 3.85 Gyr ago and restarts 2.53 Gyr ago, so it is on today. That is right for today, but the gap is not known to be real.
- **Mars may have a solid inner core.** Bi et al. 2025 (Nature, doi:10.1038/s41586-025-09361-9) report a 613 ± 67 km inner core from InSight phases. The Mars guard still says the core stays liquid, and changing that guard is Alex's call.
- **Catalogued worlds start with no mantle water** when formation did not hand one over, so they run dry. Earth, Venus and Mars still pass their catalogued checks.
- **Mars's mantle stays near 2,000 K** under its lid (InSight-era estimates are 1,600 to 1,750 K), and its crust reaches 250 km (measured 24 to 72 km). These need their own package.
- **Earth's inner core is 3,000 km** across in the model, against 1,221 km. Its size is very sensitive to the core temperature: the boundary sits at 3,866 K, and about 4,100 K would give the real size. Earth's core cooling (5,082 K to 3,866 K) is within the spread of published models.
- **An on-off (episodic) lid** was tried for Venus in a scratch run and made no difference, so it was not built.
- Every new sheet value and citation is unverified until the paper check.

## Goldens (changed on purpose)

- `tests/golden/formation-early.json`: the new hand-off fact `early.giant_impact_share` and `giant_impact_share` on each world.
- `tests/golden/formation-leftovers.json`, `formation-pipeline.json`, `formation-upheaval.json`: digests move with the new field on each world.
- `tests/golden/surface.json`: every rocky world's envelope moves, because the thermal history now has melt, mantle water and the new core start.
- `tests/golden/contract.jsonl`: formation runs (the new fact), resolved and surveyed worlds (their thermal histories), and the V3 import line.
- `tests/golden/reach/G/`: reach lines for the five new formula blocks and `sse.melt.zone`.
