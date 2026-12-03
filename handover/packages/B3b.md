# B3b: white dwarf cooling by core make-up (star census B3)

Thread "Build white dwarfs and pulsars", 1 Dec 2026. Status row: `handover/status/star-census.md`.

## What it does

A white dwarf now fades by Mestel's law with the ions its own core is made of, instead of HPT00's helium A = 4 for every white dwarf (fudge F-S23, now closed).

- **What the core is.** `sse.remnant.core_ion_mass` switches on the core mass, the physical state that decided which fuels lit: helium (A = 4) below the helium-flash core mass (0.46 solar masses), carbon and oxygen (A = 13.7, half and half by mass) up to carbon ignition (1.05), oxygen and neon (A = 17) above. A white dwarf left by a fully mixed red dwarf is therefore helium; the class or the progenitor's name never enters.
- **How it fades.** `sse.remnant.mestel_cooling` (Mestel 1952): t = τ₀ (A/12)⁻¹ (M/M☉)^(5/7) (μ/2)^(−2/7) (L/L☉)^(−5/7), inverted to L = L☉ ((t + t₀)/τ)^(−7/5) with HPT00's 0.1 Myr offset. τ₀ = 8.8e6 yr. The old law's metallicity factor (Z^0.4, a fit on HPT00's scale) is gone: Mestel's law has none.
- **Where.** `lifeline.rs` (`white_dwarf_luminosity`) for every star's life line, and the night sky's analytic stand-in in `sse-cosmos/src/stars.rs`, which had its own private t^-1.4 copy (L = 1e-3 at 1 Gyr): both now run the same two blocks, so there is one cooling law.

## Checking τ₀ (Consensus, 1 Dec)

A bare Kramers envelope (ideal gas with κ = κ₀ ρ T^-3.5, Z(1+X) = 0.02, meeting the degenerate core where the electron pressures match) gives a 0.6 solar mass carbon-oxygen white dwarf at log L = -3 only 0.24 Gyr old, a quarter of what detailed models say: the real insulating layer is the partly degenerate region above the core (Saumon, Blouin and Tremblay 2022, Physics Reports, section 3.3). So τ₀ is anchored, not derived, and that is fudge F-S37. Against Renedo et al. 2010 (ApJ 717, 183): their 0.609 solar mass sequence follows Mestel's law after log t ≈ 7.8, crystallises from log t ≈ 9.2, and at log L = -4.6 phase separation alone adds 1.38 Gyr, about 15 per cent of the age (so about 9.2 Gyr in all). This block gives 10.2 Gyr there without crystallisation, and log L = -3.2 at 1 Gyr. Yaakovyan et al. 2025 (MNRAS) confirm the scalings L ∝ M T_c^(7/2) and t ∝ T_c^(-5/2) used here.

## Goldens

Six core contract lines (every white dwarf's light, and the blocks hash), areas `pairs` and `remnants`, `formation.json`, `star-classes.json` and the base atlas pack (one old white dwarf's class code), `classify.json` (the atlas hash), `time.json` and `time-generated.json` (the white dwarf read's note), `traveller-codes.json` (a history hash), two reach files. The door `sse_physics::constant_or_base` (the sheet in force, else the shipped sheet) converts solar units for the blocks without a side door.

## Checks the tests make

`white_dwarfs_cool_on_their_own_ions`: the core make-up at 0.3, 0.6 and 1.2 solar masses; 0.6 solar masses between log L -3.4 and -2.9 at 1 Gyr and between -4.8 and -4.4 at 10 Gyr; the t^(-7/5) slope; a 0.45 helium core more than four times brighter than a 0.47 carbon-oxygen one at the same age (red under the old law, which had no ion mass).

## Left for later (F-S37)

Crystallisation with latent heat and phase separation (the Gaia Q branch), Debye cooling, convective coupling, the neutrino era, residual hydrogen burning in helium white dwarfs, an envelope block for τ₀, black dwarfs past 10^15 yr with TP9. The pair stepper's stripped donors keep the life line's composition rule by remnant mass.
