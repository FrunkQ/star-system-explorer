# W10 part 1: one near-ground wind (plan, parked)

Thread "Draw the weather on rocky worlds", 3 Dec 2026. Status: **parked**. Alex decides whether W10 is built now
or later. This is the plan for the wind that blown sand, dust, sea waves and the dust mantle all read near the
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
