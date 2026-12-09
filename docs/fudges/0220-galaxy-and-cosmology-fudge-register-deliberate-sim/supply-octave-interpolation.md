| Where | Instead of the physics | Why (as code/log says) | Real physics to replace it | Status |
|---|---|---|---|---|
| supply.rs field_at (GW0) | The linear field at a halo's shell radius is read by interpolating, in ln R, between the web's two octaves either side (a factor 2 in spacing, 8 in mass) | the web is a sum of octaves; a filter at any radius would need the field rebuilt per radius | Smooth the field with a top-hat of the shell's own radius (a per-radius kernel sum over the lattice) | stand-in |
