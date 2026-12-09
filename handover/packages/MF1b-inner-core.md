# MF1b: a solid inner core from the right melting curve and adiabat

Thread "Give Earth a solid inner core" (7 Dec 2026), from Alex's "Yes to all" (6 Dec) to the
coordinator's question 4. Found by TE1 (PR 1029): the catalogued Earth's core history gave
`inner_core_km` 0 at every step, so its Cutaway showed a liquid core.

## Cause

Two faults in `crates/sse-surface/src/core.rs`, both read against the papers.

1. **Iron melted on the wrong crystal's line.** `iron_melt_k` carried Anzellini et al. 2013's
   equation 2, face-centred (γ) iron's Simon line, to every pressure. That line ends at the
   γ-ε-liquid triple point, 98.5 GPa and 3,712 K. Above it iron is hexagonal (ε) and melts on
   their equation 3, (P − 98.5)/161.2 = (T/3712)^1.72 − 1, fitted 50 to 205 GPa, 6,230 K at the
   inner core boundary's 330 GPa. The γ line gives 5,823 K there, 400 K too low, and runs
   shallower than the core's adiabat near the centre, so the freezing radius jumped thousands of
   kilometres once it moved at all.
2. **The adiabat was a constant-expansion stand-in**, T = T_cmb exp((R_c² − r²)/D²), with one
   expansivity and the core's mean density. It rose only 1.26 times from the core's top to 1,221 km
   (about 1.36 from PREM densities and γ 1.5). Now T = T_cmb (ρ(r)/ρ(R_c))^γ, ρ the core's own
   Vinet compression at each pressure (the law that already sized the core), γ = 1.5 for liquid
   iron (Alfè, Price and Gillan 2002). Both curves depend on radius alone, so they are tabled once
   per world (129 points) and the inner core is read off the table each step: no added cost.

With the curve right, the light elements' drop `melt_depression_per_light` (fudge register) had
been calibrated against the wrong curve ("set so Earth's inner core is born 0.5 to 1.5 Gyr ago").
It is now the published size: about 700 K below pure iron at 330 GPa for Earth's 0.1 light share
(Anzellini et al. 2013, citing Alfè et al.), 1.124. The linear form is still a stand-in until MP21.

Not the low heat flow fault. The catalogued Earth loses 38.7 TW today, the formation fixture
38.1 TW; the surface loss barely differs between them. Heat flow stays parked.

## Results (catalogued Sol, as the app reads it)

| World | Before | After |
|---|---|---|
| Earth | no inner core at any age; core top 4,050 K | inner core 1,690 km, born 0.56 Gyr ago; core top 4,196 K; dynamo on |
| Earth fixture (formation's mantle water) | inner core 2,580 km, born 0.55 Gyr ago | 2,080 km, born 1.31 Gyr ago |
| Mars | liquid core | liquid core |
| Venus | liquid core, no dynamo | same |

All 14 core guards in `core_tests.rs` pass, none moved.

## Checks

- `iron_melts_on_anzellinis_lines` (absolute: 3,712 K at the triple point, 6,230 ± 30 K at 330 GPa):
  seen red on main's curve (5,823 K).
- `catalogued_earth_has_a_solid_inner_core` (kernel, the catalogued Earth through
  `body_conditions`: 600 to 2,400 km today, born under 2 Gyr ago, dynamo on): seen red on main
  ("inner core 0 km today in a 3410 km core").

## Honest gaps, not tuned

- **Earth's inner core is too big**: 1,690 km against the real 1,221. The size is exquisitely
  sensitive: from the centre to 2,800 km the core top's freezing temperature only spans 4,340 to
  4,050 K, so 1,221 km needs the core top at about 4,290 K and the history leaves it at 4,196 K.
  Both are inside Anzellini's 4,050 ± 500 K. It is a real property of iron cores (Labrosse 2015's
  two exponents are nearly equal too), so any small error in the core's cooling shows up large here.
- **A world from facts starts with a dry mantle.** A catalogued or typed rocky world has no
  formation hand-off, and its bulk water comes only from a typed makeup, so its surface oceans do not
  count. Its mantle starts with almost no water and creeps stiffer; for Earth it costs about 60 K
  of core cooling. Working the start water back from today's ocean through the magma ocean block
  gives only 0.07 oceans (formation gives 0.25), so that alone would not change the result; left for
  the heat flow track.
- The core's conducted heat along the adiabat (`adiabatic_flux`) still reads the one expansivity
  `alpha_core` at the core's top. The new adiabat is about a third steeper there (γρc_p/K ≈ 1.3 at 142 GPa); making it
  read the same adiabat moves every dynamo date, so it is its own package.

## Fault F2 (field draw re-roll): a mantle at −345 K

Found by the field draw re-roll sweep (`from_star_tests::a_drawn_star_keeps_its_own_companions`), reproduced
on main with universe g10 (`u:g10/cell:2.-1.2/halo:2/cell:1201_-4_-5/sys:f137879k7`, body 0): 0.03 Earth masses
at 0.29 AU from a 5 solar-mass star, surface 3,590 K. The mantle started at the magma ocean's 1,950 K, colder than
its own surface. The implicit step's floor (the surface plus 1 K) then put the trial temperature at 3,590 K, and
the step closed its heat sum with the flows of that hot, fully molten state (melt carrying 1.7e14 W out) applied
to the real 1,950 K mantle: each step took 40 to 60 K off, below zero by about 0.1 Gyr.

Fixed at the cause, two rules: the mantle starts no colder than its surface (a surface that hot keeps its magma
ocean); and the mantle loses at most the heat it holds above its surface, which the lid's own losses already
obeyed: what it cannot pay never leaves through the surface (the energy ledger closes; `energy_is_conserved_over_a_life`
green). Test `a_lava_world_never_cools_its_mantle_below_its_surface` seen red without the fix (the same panic,
−429 K). Not a clamp on the output: the step no longer reads flows its mantle does not have.
