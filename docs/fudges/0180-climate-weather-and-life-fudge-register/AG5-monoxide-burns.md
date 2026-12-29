| Where | Instead of the physics | Why (as the code or log says) | Real physics to replace it | Status |
|---|---|---|---|---|
| AG5-monoxide-burns. block `sse.atmosphere.water_splits`, `Sum::burnt` in `crates/sse-air/src/march.rs` | Every molecule of water split by light from 170 to 185 nm burns one of carbon monoxide, over any world with water, however dry its upper air or thick its haze. Methane is not burnt, and lightning makes nothing | A sum of the upper air's chemistry is far too slow for every step | Counting photons gas by gas in the upper air, as Zahnle et al. 2020 do | stand-in |
