# TX0: the sources behind shrinking worlds and thin air, and their data sheet rows

Done 1 Dec 2026. Shrinking worlds and thin air design (`handover/design/SSE4-shrinking-worlds-and-thin-air-design.md`), sections 7, 10 and 12: read the source behind every figure and score it on the citations list, and add the data sheet rows the later packages read.

## Sources scored

All 29 of section 12's papers were already on the list, unchecked. Each was found through Consensus and its abstract (and open excerpts) read against what the design says it says. 28 are **confirmed**, with the citation found and the key figures in each file's `note` (`handover/citations/papers/`). Rider-Stokes et al. 2025 [S1] was not found through Consensus and stays unchecked for the picture track (the design thread read its page).

Three things the reading changes, none of them in this package's power to fix (the design is the design thread's):

- **Electron-stimulated desorption is negligible at Mercury** (Killen et al. 2025 [E7]: at most about 6e18 Na+ per second at the cusps, about 0.05% of proton sputtering). The design's source table lists it under auroral rain as if it mattered; TX4 should expect it to come out tiny, which the physics will do by itself.
- **Earth's Dungey cycle is several hours** (a substorm), against Mercury's minutes (Slavin et al. 2021 [M4]). The design's "about an hour", marked from memory, is short.
- **Killen et al. 2022 [E8] has an erratum** to its equation 4 (a density symbol removed); TX4 should use the corrected form.

## Rows added (`scripts/shrink_rows.py`)

| Row | Value | Source (read in the abstract) |
|---|---|---|
| `iron.expansivity_liquid` | 2.42e-4 K⁻¹ | Kamiya et al. 2021, liquid Fe at 1 bar, 1818 to 1998 K |
| `earth-core-liquid.density_step_freezing` | 600 kg/m³ | PREM, as Cao and Romanowicz 2004 quote it; Shearer and Masters 1990 bound it below 1000 |
| `crust-rock.faults.displacement_length_ratio` | 6.5e-3 | Watters et al. 2000, Mercury's lobate scarps, ± 3.2e-3 |
| `crust-rock.faults.thrust_dip` | 30° | Broquet and Andrews-Hanna 2026 (25 to 35° argued); below 25° unsupported (Watters 2021) |
| `na.desorption.photon_cross_section` | 3e-24 m² (3e-20 cm²) | Yakshinskiy and Madey 2000, about 5 eV photons, Na on SiO₂ |
| `na.desorption.electron_cross_section` | 1e-23 m² (1e-19 cm²) | the same, 11 eV electrons |
| `na.sputtering.binding_energy_feldspar` | 7.9 eV | Killen et al. 2022 (Morrissey et al. 2022's molecular dynamics for albite) |

Nothing reads them yet: TX1 (radius history), TX2 (faults) and TX4 (thin air) will.

## Not done, and why

- ~~Ionisation lifetimes~~: added later on 1 Dec 2026, once Alex uploaded Huebner and Mukherjee 2015 (accepted manuscript). Each element row in `scripts/photo_rows.py` (`IONISATION`) now carries `photoionisation.rate_1au_quiet` and `rate_1au_active` from Table 1 (pages 84 and 85) for H, He, Li, C, N, O, Ne, Na, Mg, Al, Si, S, Ar, K, Ca, Mn and Fe. The same tables verified the sheet's three recalled molecule lifetimes (water 8.29e4 s, CO₂ 4.95e5 s, CO 1.34e6 s summed over the quiet-Sun branches), which agree at two figures and are now marked verified.
- **Sputter yields per mineral.** The papers give them as tables against ion and energy (SDTrimSP, SpuBase), which want the table block that TX4 already waits for. The binding energy is the material property behind them and is on the sheet.
- **A deep-core expansivity.** Kamiya's number is at 1 bar; deep in a core the pressure makes it several times smaller. The radius history should take it through an equation of state, not a second constant.

## Checks

`scripts/check.sh` green (fmt, clippy, all tests, audits). The base reference pack was rebuilt (`python3 scripts/build-base-reference.py`); no golden moved, since nothing reads the new rows.
