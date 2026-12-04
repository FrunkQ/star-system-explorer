# W10 part 1: one near-ground wind (parts 1 to 3, thin-air threshold)

Thread "Draw the weather on rocky worlds", 3 Dec 2026. Alex: "Fix the wind". Design and what remains:
`handover/design/SSE4-near-ground-wind-plan.md`.

## What changed

- **The 10 m wind is held to the world's heat engine** (`sse_climate::wind::drag_scale`). The circulation keeps the
  pattern; its strength near the ground is the smaller of the circulation's and what the engine can keep up against
  drag: ρ C_D ⟨|V|³⟩ = `dissipation_share` × the heat the ground hands the air (sunlight reaching the ground and the
  heat from inside, less what the ground radiates straight off, h / (h + 4σT³)), iterated to its fixed point.
  Venus 9 to 36 m/s becomes 0.2 to 0.5 (Venera 0.4 to 1.3); Titan 4 to 18 becomes 0.5 to 0.7 (Lorenz 2021: about
  0.5); Mars unchanged; Earth's factor 0.91.
- **Daytime thermals in the 10 m wind's spread over land** (`Climate::convect_m_s`, `land_wind10_at`,
  `wind::daytime_for`): the ground's daily swing from a linear surface balance with the day's inertia, the mixed
  layer by encroachment, Deardorff's w*, (κ/2)^⅓ w* per component for half the day; calm-air stirring by
  Beljaars's √(U² + (β w*)²).
- **The day's ground inertia** from Presley and Christensen's conductivity of grains under a gas
  (`wind::diurnal_inertia`): Mars 252.
- **Thin-air sand threshold** (`saltation::thin_ratio`): Andreotti et al.'s Θ D = 8.8 below a Galileo number of
  about 3, as a ratio on Shao and Lu's inertial part. Needs the air's viscosity, now Chapman–Enskog per gas
  (`saltation::viscosity`; Earth 1.84e-5 Pa s, Mars 1.2e-5, Titan 6.7e-6, Venus 3.2e-5).
- Blown sand stays on its old tuned wind (fudge row 0100 reworded): on the one wind Mars's sand never starts.

## Evidence

- New tests `wind_tests::thick_air_is_calm_at_the_ground` (seen red on the old wind) and
  `thin_air_keeps_its_circulations_wind`.
- Goldens moved on purpose: the core contract (Earth's waves about 15% lower, e.g. a 0.50 m train to 0.42 m; Titan's
  weather cells' 10 m wind 17 m/s to 0.65; Earth's weather spread 9% lower), the climate and light area goldens, the
  weather goldens, and the cover and wear goldens (Mars's slightly lower sand threshold in thin air; the air-mass
  reach reads the 10 m wind).
- Cost: a few operations per band once per climate (the drag fixed point 8 steps, the thermals' 8); not measurable
  in the test timings.

## The rogue planet's sea

`sea::helium_tests::a_rogue_planet_holds_a_superfluid_helium_sea` asserted waves on a sunless world; its 6e-7 W/m²
drives under 1 cm/s, below helium's slowest wave. Alex, 3 Dec, said yes to changing it: it now asserts no
wind-raised waves only. Waves from other causes (impacts, tides), which a superfluid would hardly damp, are noted in
the design (section "Waves without wind").
