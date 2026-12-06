| # | Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|---|
| GU3c-bed-grain | `crates/sse-surface/src/rivers.rs` `at_site` | The bed grain is the ground character's river gravel (2 cm at 2°, scaled with slope, 2 mm to 20 cm), and grains are rock (2650 kg/m³) or, on an ice world, ice (917) | No sediment sorting along the river is modelled; Parker's relations are fitted to gravel beds | Downstream fining from the wear's own sediment, and sand-bed geometry (Wilkerson and Parker 2011) where the bed is fine | Open |
