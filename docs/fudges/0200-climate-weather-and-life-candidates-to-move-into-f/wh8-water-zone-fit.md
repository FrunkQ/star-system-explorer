| Where | What it computes | Blocks it would need | View that would show it |
|---|---|---|---|
| sse-kernel/src/zones.rs `seff` | The starlight at each liquid-water zone edge, relative to Earth's, from the star's temperature (Kopparapu et al. 2014 polynomial; coefficients already pack data) | `climate.zone_edge_flux(teff, s_sun, a, b, c, d, t_origin)` as a formula block, so a pack can swap the fit, not only its numbers | The system edit strip's "Liquid-water zone starts/ends" ticks, with "Why?" opening the block |
