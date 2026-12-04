# W10 part 1: one near-ground wind

Thread "Draw the weather on rocky worlds", 3 Dec 2026. Alex, 3 Dec: "Fix the wind". Status: parts 1 to 3 and the
thin-air sand threshold **built** (package log `handover/packages/W10-wind.md`); blown sand stays on its old wind
until Mars sand start-up is closed (below); part 4 (dust devils) and background dust parked with it. This is the plan for the wind that blown sand, dust, sea waves and the dust mantle all read near the
ground. It is a design document, not a ruling. It sits under W10 in `SSE4-weather-review.md` section 8.

## Why

PQ20 wanted background dust on Mars between storms. Tried on the climate as it stands, the dust came out at
optical depths of 100 to 1000. The cause is the wind, not the dust.

- **Blown sand reads the wrong wind.** `sse_climate::saltation::mean_wind` takes `ten_metre_share` (0.5) of the
  season's thermal-wind scale (`Season::wind_m_s`), plus a small gust term. On Mars that scale runs at 25 to 50 m/s,
  so its "10 m wind" is 18 to 30 m/s, against a real 2 to 10.
- **The climate already has a proper 10 m wind.** That is `wind10_m_s` with spread `gust_m_s` (W-wind10, Monahan
  2006). Its mean speeds are about right on Mars (2 to 8 m/s) and Earth (3 to 8).
- **Sand was left on the old wind on purpose.** On the 10 m wind, Mars's dunes stop (W-wind10 log, fudge row 0100).

## Measured on 3 Dec (work saved, not merged)

The patches are kept in project files at `sse4/parked/`:
- `W10-convective-gusts.patch`: convective gusts, plus sand and the dust mantle moved onto the 10 m wind.
- `W10-background-dust.patch`: background dust from saltation and sandblasting, untuned.

**Convective gusts.** Each band's sunlit ground swings by π/2 of its mean absorbed sunlight. A linear surface
balance shares that swing among three sinks:
- conduction into the ground, I √ω at 45°;
- radiation, 4σT³;
- bulk sensible transfer, ρ c_p C_H U, with C_H = (κ / ln(10 m / z0))².

The boundary layer then deepens into the troposphere's stability by encroachment (Tennekes 1973), capped at the
thermal depth. From that come w* (Deardorff 1970) and the spread of each component, (κ / 2)^⅓ w* (Panofsky et al.
1977). The spread is added for the day's share. The cost is a few operations per band, too small to measure.

Results:

| World | Thermals add (day mean) | 10 m mean speed over land | Sand on that wind |
|---|---|---|---|
| Mars | about 0.9 m/s (w* about 2.3; observed 4 to 6) | 2 to 8 m/s | mid-latitudes never start (a start needs a mean near 16 m/s); poles about 6% (ice sand). "Mars has dunes" still fails |
| Earth | about 0.9 m/s | 3 to 8.5 m/s | about a third to a half of the time outside the tropics |
| Titan | about 0.1 m/s | 4 to 18 m/s (measured about 1) | moves nearly all the time |
| Venus | about 0.2 m/s | 9 to 36 m/s (measured about 1) | moves nearly all the time |

## Honest faults (now on the fault list)

1. **Mars sand runs on a tuned share of the upper wind.** It uses `saltation.ten_metre_share` and `gust_share`
   (fudge row 0100), not a near-ground wind. Mars's dunes, the PQ19 dust mantle and the survey's sand all depend on
   it.
2. **The 10 m wind is far too strong in thick air.** `Circulation::prevailing_wind` is 0.4 of the thermal-wind
   scale times a shape, with no drag or density term. Venus reads 9 to 36 m/s at 10 m and Titan 4 to 18, against
   about 1 measured (Venera landers; Huygens). Titan's sea waves (`sse-kernel` `sea.rs`) read this wind.

## The plan: four parts, in order

1. **Surface wind from an energy balance.** The prevailing 10 m wind becomes the wind the circulation's heat engine
   can keep up against ground drag: dissipation ρ C_D |u|³ equals the efficiency times the heat carried. This is
   the dissipation scaling Lorenz used for Titan; the exact paper is to be found and cited before building. On an
   order-of-magnitude check it gives Venus and Titan about 1 m/s and Earth about 10. It replaces the bare 0.4 share
   and fixes fault 2. It moves sea waves everywhere.
2. **Ground thermal inertia per world.** Today `heat_capacity.ground_inertia_si` is 1500 on every world; Mars is
   about 250. Better still, take it per cell from the surface's cover. This sets how hard the ground heats the air
   by day.
3. **Radiative heating of the boundary layer.** In thin CO2 air the hot ground heats the layer by infrared as much
   as by contact (Spiga et al. 2010). That deepens Mars's layer and raises w* towards the observed 4 to 6 m/s.
4. **Dust devils as a heat engine** (Rennó et al. 1998). Wind and pressure drop come from the surface-air
   temperature excess and the layer depth. Dust devils are the real starter of Mars sand and the source of its
   background dust. No tuned dust-devil constant.

After these: blown sand, the dust mantle and the background dust all read the one near-ground wind, and the
`saltation.ten_metre_share` and `gust_share` fudges go. The "Mars has dunes" test stays as written. If Mars's
dunes still do not come out, that is reported, not fitted.

**Blast radius.** Sea waves, blown sand and dunes (survey, wear), the PQ19 dust mantle and weather dust. It changes
the surface-cover and wear goldens and probably the core contract, so it goes in the core lane one at a time.

## Where it stands (3 Dec, evening)

| Part | State | What it gives |
|---|---|---|
| 1 Surface wind from an energy balance | built (`wind::drag_scale`) | Venus 0.2 to 0.5 m/s, Titan 0.5 to 0.7, Mars unchanged (its circulation is the tighter limit), Earth about 9% calmer |
| 2 Ground inertia | built for the day's skin (`wind::diurnal_inertia`, Presley and Christensen 1997) | Mars 252 (maps: about 250); the seasonal skin keeps 1500 |
| 3 Thermals | built (`wind::daytime_for`, `convective`) | Mars w* 4 to 5 m/s, mixed layer 5 km; Earth 1.5 to 2 m/s, 1.5 km; Titan 0.08 m/s, 400 m. Spiga's radiative heating not needed to reach Mars's observed range, so not added |
| Thin-air threshold | built (`saltation::thin_ratio`, `viscosity`) | Earth, Venus, Titan unchanged; Mars 1.73 to about 1.6 m/s (its 250 µm sand sits at G 4.5, just outside the regime) |
| 4 Dust devils | parked | Rennó's sum gives Mars about 33 m/s, short of the model's sand threshold |

**Mars sand start-up is open science.** On the one wind Mars's mid-latitude sand never starts: a start needs about
55 m/s at 10 m against a true 2 to 8. Wind tunnels at Mars conditions measure thresholds of 0.55 to 0.82 m/s
(Swann et al. 2020; Musiolik et al. 2018; Andreotti et al. 2021); the model's is about 1.6. Three routes close the
loop, each a quick sum, none started:

1. **The easiest-moved grain** as dune sand (Kok et al. 2012), in place of one 250 µm grain everywhere.
2. **Cohesion falling with gravity** (Musiolik et al. 2018: about two thirds less under Mars gravity, fewer contacts).
3. **Sullivan and Kok's (2017) sporadic start rule**: grains moving now and then between the impact and fluid
   thresholds start saltation over long fetches. It replaces our "one ten-minute wind above the fluid threshold a
   year" rule, itself a fudge.

Routes 1 and 2 together reach only about 1.25 m/s, still no starts; route 3 is the literature's leading answer.
Until one lands, blown sand reads the tuned `saltation.ten_metre_share` wind (fudge row 0100, now worded as the
stand-in it is), and the switch to the one wind, part 4 and background dust wait with it.

## Waves without wind (note, 3 Dec; not started)

Alex, on the sunless helium sea that the drag balance leaves without wind-raised waves: "Would a wave on a helium sea
ever stop. So a different mechanism for waves... Impacts?" The test now asserts no wind-raised waves only. A quick,
general sum for waves from any cause, on any sea of any liquid, would need:

- **Damping.** The liquid's own viscous decay, 1 / (2 ν k²) per train (`sea.rs` `trains` already has it). For a
  superfluid only the normal component is viscous: ν = η_n / ρ, with the normal fraction ρ_n / ρ falling steeply
  below the lambda point (about (T / T_λ)^5.6; Landau's two-fluid model). That needs a normal-fraction curve on the
  data sheet's helium row. Add losses at shores and floors: a wave crosses the sea in L / c_g and loses a share at
  each shore (a beach reflection coefficient, a fudge row), and bottom friction where the sea is shallow. On a
  1.8 K helium sea a 100 m wave would ring for centuries on viscosity alone, so the shores set its life.
- **Sources.** Impacts at the world's present rate, from the crater chronology the surface already runs
  (`sse-surface` `impacts.rs`, Neukum 2001, scaled to the world), each putting a share of its kinetic energy into
  waves (Ward and Asphaug 2000 give the share for impact tsunamis; a fudge row until checked). Tides from any moon
  or star (`sse.tides.ocean_range` already exists). Quakes could follow later.
- **The sum.** The sea's wave energy is source power times life, E = P τ, giving a typical height √(8E / (ρ g));
  only waves above the ripple cut-off count.

Size: a small general block, one function per sea with two fudge rows (wave share of impact energy, shore
reflection) and one new data-sheet curve (helium's normal fraction). Nothing in it is heavy to compute. A rogue
planet has almost no impacts (no belts, only interstellar bodies), so its sea would still be nearly still, but for
the right reason.
