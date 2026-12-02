# PL2: hot ions, and the energy and material that reach each moon's faces

Thread "Build the plasma ledger for moons", 2 Dec 2026. Design: `design/SSE4-magnetospheric-plasma-design.md` sections 4.5 to 4.9, with the designer's rulings of 2 Dec 2026 on 4.5 to 4.7 now written into the design. Moves field outputs (new fields only), so core lane.

## What was added

- **Electrons onto each face** (`belts.rs` `moon_grounds`, `FieldRead.moon_ground`). An electron's drift round the planet, ω = 3 L pv / (2 e B0 R²), runs against the spin where the dipole points along it (Jupiter, Saturn) and with it where reversed (Earth, `Body.polarity`). Each energy band lands on the face it overtakes: trailing below the crossover where drift keeps pace with the moon, leading above. The belt gate now uses the same signed drift.
- **Hot ions** (`hot.rs`, `FieldRead.hot`), four blocks in `plasma.json`:
  - `sse.plasma.hot_energy`: twice the disc's rotation energy (PL-hot-energy).
  - `sse.plasma.hot_ion_energy`: E/B constant, 1 MeV at 505 nT (PL-hot-moment).
  - `sse.plasma.hot_ion_flux`: F = ⅜ P (f_p v_p + (1 − f_p) v_h), f_p 0.71 (PL-hot-proton-share).
  - `sse.plasma.charge_exchange`: Lindsay and Stebbings 2005 fits for H⁺ and O⁺ on O (PL-charge-exchange).
  - Pressure P = A L^−2.9 S(L) in a sheet 0.12 of the distance thick (PL-hot-profile, PL-hot-sheet); A from E = 3/2 ∫ P dV between the rings' edge and the magnetopause; S(L) is survival through each gas ring crossed inward in the transport time. Beta is reported as a guard only.
  - Faces: trailing share 1 − ½ min(1, gyroradius / moon radius) (PL-ion-face).
- **Own shields** (`lib.rs` `own_shields`): a moon's measured dipole (`MoonOrbit.surface_field_t`, from `measured-fields.json`) meets its host's by pressure; lines close below cos²λ = R/r. Energies in `moon_ground` are globe means after the shield; the polar caps get them divided by (1 − `shielded_share`) (PL-own-shield).
- **Cold ions onto trailing faces** (`plasma.rs` `cold_onto_moons`, block `sse.plasma.cold_delivery`): steady outflow ρ = Ṁ / (4π k_s x² v_r), k_s 0.11, v_r rising with distance and set by the transport time; trailing flux ρ v_rel / (2 × 5) (PL-cold-disc). `moon_ground` carries kg/m²/s, mean ion mass and density, for dirty ice (PQ10c).

## Results (Solar System fixture)

| Moon | Kernel | Measured | Ratio |
|---|---|---|---|
| Europa hot ions | 1.87e-2 W/m² | 2.69e-2 (Cooper et al. 2001) | 1.4 low |
| Ganymede hot ions, polar cap | 2.39e-3 | 3.17e-3 | 1.3 low |
| Callisto hot ions | 1.99e-4 | 1.62e-4 | 1.2 high |
| Europa electrons | 2.19e-2 | 0.098 | 4.5 low (the belt, PL0) |
| Europa all particles | 4.06e-2 | 0.125 | 3.1 low |
| Europa electron crossover | 24 MeV | about 25 MeV | |
| Mimas electron crossover | 1.1 MeV | MeV electrons on the leading lens | |
| Ganymede shield latitude | 48° | 30 to 40° (Khurana et al. 2007) | |
| Jupiter hot pressure, 20 radii | 0.55 nPa | 2 nPa (Fu et al. 2024) | 3.7 low |
| Europa cold ions | 65 per cm³ | about 110 (Bagenal et al. 2015) | 1.7 low |
| Europa cold ions onto trailing face | 6.8e7 per cm² per s, 22 u | | |

Jupiter's hot ions hold 9.97e18 J; Saturn's 2.85e17 J. Saturn's hot-ion survival is 4% at Mimas, 8% at Enceladus, 53% at Tethys and 100% from Dione out.

## Honest faults

- Europa's electrons stay 4.5 times short (the belt's own fault, PL0), so all particles together are 3.1 low, just outside the bar.
- Jupiter's hot pressure is 3.7 times low at 20 radii, a little past the 2.4 to 3.3 the ruling expected, because the total is held at twice the rotation energy and the kernel's rotation energy is 1.5 low (PL1).
- Mimas still gets 2.9e-3 W/m² of hot ions though only 4% survive: the ring of gas is likely too narrow to shield it fully (PL-gas-ring).
- Io's hot ions survive 86%, but measured ions are depleted there (wave scattering, not modelled).
- Ganymede's shield is 48°, not 30 to 40°: one boundary for every energy and species.
- Ganymede's flow deflection uses Europa's 5, not the measured 3.
- Io's cold torus comes out several times thin (300 against about 2000 ions per cm³), since its thickness is a share of distance and the plasma rate is 1.9 low; PL1b's derived thickness is the fix.

## Checks

- `pl2_electrons_onto_moons_by_face`: hemispheres sum to the globe; Europa trailing over three times leading; the crossover between 10 and 60 MeV.
- `pl2_hot_ions_onto_moons`: Europa, Ganymede and Callisto within three of Cooper; Europa trailing over leading; Ganymede's shield between 25° and 55° and its polar cap equal to the unshielded value; Europa's cold ions within three of 110 per cm³; Saturn's survival under 0.2 at Mimas and over 0.9 at Dione. Seen red with the profile index at 6.
