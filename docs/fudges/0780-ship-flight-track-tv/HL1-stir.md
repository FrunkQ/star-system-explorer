| # | Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|---|
| HL1-stir | `stir` (0.6) and `tones` (16) in `nav.descent.hang`; the gust run in `crates/sse-nav/src/hang.rs` | How fast the air gusts at a height is a set share of the speed of the world's rising air there, made of sixteen swirl sizes drawn from a key, one after the other as she flies through them | The weather kernel gives a mean wind, not its gusts | A turbulence spectrum from the local shear and stability at the ship's level and all down the line | stand-in |
