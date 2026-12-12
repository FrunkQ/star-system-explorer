# PU1: one substance door, and seas of mixed liquids

Thread "Check water-ammonia seas work" (10 Dec 2026). Step 1 of 5 of the phase unification (track PU, status
`handover/status/phase-unification.md`). Alex: "all substances need to use one system otherwise a change in one
place breaks a lot"; "what works for water should work for nitrogen or methane by default. just runs the same physics
over the right set of data"; every step a block in the pipeline.

## The fault

A V3 user's water-ammonia worlds came out frozen in V4. The importer counted any V3 sea whose name held "water" as
plain water and dropped the ammonia; V3's methane, ethane, nitrogen and ammonia seas were dropped whole. The kernel
then allowed liquid water only between a typed 273.15 K and 373 K, sea ice at a typed 271 K, and the climate's ice
line at a typed 263.15 K for water seas only. Before: Synthetic Sol's Earth moved to 2.5 AU (191 K) had no liquid sea
with water or with water-ammonia (`sea_mixture_tests`, first run).

## What it does

- **The substance door** (`crates/sse-reference/src/substance.rs`). For any substance: its melting line (the row's
  solid-liquid phase boundaries, water's IAPWS lines; a row with only a triple point has the simple table, the line
  upright through it), its boiling line (liquid-vapour boundary, else Clausius-Clapeyron from the triple point), and
  where a mixture starts to freeze. The climate's substance list carries each row's door melting point and heat of
  fusion, so seas and frost read one source.
- **A mixture's freezing point.** One solute with a measured liquidus on the sheet reads it (depressions below the
  pure solvent's melting line, so pressure is the door's); otherwise the ideal-solution law, the new block
  `sse.ocean.solution_freezing_point` (1/T = 1/T0 - R phi ln x / L; Atkins topic 5B), with each solute's ions and
  osmotic coefficient. Never colder than a eutectic the sheet gives.
- **Sheet rows** (`scripts/solution_rows.py`): mixtures `water-ammonia` (CRC liquidus 0.5 to 30 % NH3; eutectic
  176.2 K at 32.6 %, Marion et al. 2012 quoting Kargel 1991) and `salt-water` (CRC liquidus 0.5 to 22 % NaCl; ions 2,
  osmotic 0.93). Checked at load.
- **Seas read the door.** A world's sea is `sea.liquid` (a sheet substance id) and `sea.dissolved.<solute>` (share of
  the liquid's mass); none stated: water with the climate pack's `defaults.sea_dissolved` (Earth's 3.5 % salt, fudge
  SEA1). The sea is liquid where it is above its freezing point, below its boiling line and critical point, under
  more than its triple pressure (`sse-surface` `climate.rs`). The climate's ice line sits `edge_below_freezing_k`
  (7.9 K) under the sea's own freezing point, for any liquid (SEA2). Sea ice and floods read the sea's lines
  (`WorldClimate.sea`, `cover.rs`). The place model reads the door for its liquid (its methane special retired).
- **Importer.** Every V3 liquid with a V4 sea: water, salty water (3.5 % NaCl), water-ammonia (the eutectic make-up,
  as V3 melts it at 173 K), ammonia, methane, ethane, nitrogen, CO2, H2S, sulphuric acid, SO2. The rest (molten rock,
  metals, interior-only fluids) are listed in the import report.

## Retired

`base-surface` `cover.sea_ice_k` 271; `base-climate` `ice.t_ice_k` 263.15; `water_boils_k` (373.15 K and a typed
latent heat); `climate.rs`'s 273.15 to 373 K window; `place/model.rs`'s 273.15 K, 373.15 K, 611 Pa and 90 to 190 K
methane window.

## Checks

`sse-reference` `substance_tests` (water melts at 273.15 K and boils at 373.1 K on its own lines; methane's simple
table; Earth's sea 271.05 K, and the law agrees within 0.1 K; 30 % ammonia 189.1 K, eutectic 176.2 K; two solutes;
no heat of fusion says so). `sse-kernel` `sea_mixture_tests`: the 191 K V3 water-ammonia world keeps a liquid sea and
plain water freezes; a V3 methane sea at 13 AU is liquid methane with no code of its own.

## Goldens moved (on purpose)

Core `contract.jsonl` (5 lines) and areas `ground`, `landforms`, `light`; `place`, `surface-cover`, `surface-wear`,
`weather`, `weather-swap`, `weather-storms`; `block-contracts.txt` gains the new block. Every number was read:

- Earth's sea now freezes at 271.05 K (3.5 % salt on the measured liquidus) where the cover used a typed 271.0, and
  the sea-ice edge sits 7.9 K under that (263.15 K, as before). Climate bands move by at most 3 mK; currents,
  waves, rivers and erosion by about 1e-4 relative; Earth's rain 0.838 to 0.840 m/yr. Quick Earth floods 116 fewer
  cells at level 0 (303,280 to 303,164; full Earth 2 fewer), which joins one island to its range, so the landform
  register's later ids shift by one. Hashes and stack keys move with the new sheet rows and block.
- Wet super-Earth (`tests/fixtures/surface/bodies.json`) states oceans but no air (0 bar). The cover already said its
  water boils away below the triple point; the climate used to call it liquid anyway (any world with oceans at 273
  to 373 K). Now both read the same door, the climate has no sea and so no sea-ice albedo, and its 70 N ground point
  warms from 189 K to 223 K, gaining frost polygons. That is the honest answer for an airless sea.

- Re-blessed on main after 188 merged commits (11 Dec). That run showed a gap: conditions built outside the
  surface code (the weather op's Earth) name only the liquid, so the sea read as pure water, its ice edge sat 2 K
  higher and the poles came out 2 K colder. Now `sea_freezing` and `sea_make_up` share one rule: nothing stated as
  dissolved means the pack's default make-up for that liquid (SEA1). After the fix the moves are the small ones
  above, plus desert rain about 0.3 % lower at a few places.

## Not yet (steps 2 to 5)

Still step 1: the ocean currents' water under sea ice held at its freezing point (arrives with the field draw
branch) must read the sea's freezing point from the door, not a fixed water number.


2 ice shells and interiors (`T_MELT_ICE_K`, life under ice, icy ground, the brine block's pure 273 K, a high-pressure
ice floor from the table); 3 weather and life (snow and rain at 273 K, supercooled cloud 248 to 273 K, degree-days,
plant growth base, rivers, `wet_floor_k`); 4 the Substances and Mixtures pages; 5 data waves (full tables for
ammonia, methane, nitrogen, CO2; HCN, sulphur, sodium, potassium rows). Fudges SEA1 to SEA3.
