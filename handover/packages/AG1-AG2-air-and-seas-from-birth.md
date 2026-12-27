# AG1, AG2 and AG4's first form: every world's air and seas, from birth to any date (27 Dec 2026)

Asked by: Alex, 26 Dec 2026 21:26 UTC, "yes to all" (air that ages is the one system for how air and seas come and go).

## What there is now

`crates/sse-air` is one sum of what a world holds: sea, steam, eleven gases by name and one row for any other, what of them
lies frozen, and the carbon dioxide in its rock. Formation starts it, the kernel reads it at a system's age, and a look ahead
carries it on. Each asks for it through `Sky`: a star's light, its hard light, its wind, and the heat of the world's ground.

- **Birth.** Gas caught from the disc (`captured_gas`), what the magma ocean breathes out by molecule, and nitrogen by the
  carbon and ice that brought it (`birth_nitrogen`).
- **Warmth by its own gases** (`gas_infrared_depth`, `vapour_column`, `wet_air_ceiling`, `churning_ceiling`). Earth, Mars and Venus
  come out at 288, 215 and 737 K within a few kelvin. No typed 30 K, no Earth air.
- **Loss.** Hydrogen climbs out no faster than it can get through the rest (`diffusion_limited_escape`, Zahnle et al. 2019), or
  no faster than the light can lift it (`energy_limited_loss`, now with the share that falls for heavy worlds), and drags
  heavier gas along (`hydrogen_wind`). Spare light and the star's wind take the rest, as GD2 had it.
- **Rock** (AG4, its own commit): rain on bare land takes carbon dioxide (`land_runoff`, `rock_uptake`), buried crust gives it
  back by the world's own heat (`carbonate_return`). A dry, frozen or drowned world takes none.

## Copies that are gone

`xuv_fluence` in `early.rs` with `sse.atmosphere.envelope_loss`; `escape_flux` in `atmos.rs`; the oxygen block's own 2.5e13 and
its twin in the tests; the steam ground in `world_date.rs`. The one climbing limit is a law for any world: 3.0e13 for Earth
is what it gives, not a number in it.

## Faults found on the way, and their causes

1. **Rock made hydrogen without end.** The gas was split at a melt's oxygen fugacity as if the melt never changed, so a wet
   world turned 0.7 per cent of its mass into hydrogen, several times what its iron could rust for. Now each hydrogen made
   rusts two irons and the melt answers (`redox_after_gas`). A world too small for a magma ocean keeps its ices as they came.
2. **Cold deep seas boiled.** Past water's critical point a sea was taken for steam and heated by a fit made for more light
   than Earth's. The fit is asked only past the runaway limit.
3. **Thick airs were twice too hot.** The grey law leaves out churning; `churning_ceiling` holds the ground under the adiabat.

## Spread of worlds

SPREAD

## Checks

CHECKS

## Left out, on purpose

- Loss by the fastest molecules alone (Jeans), sulphur and noble gases, carbon monoxide turning to dioxide in wet air (AG5):
  carbon monoxide airs last too long until then.
- Steam leaking over a cool sea: its cold trap is taken as perfect.
- Oxygen dragged from steam is counted as taken by the rock.
- A look ahead keeps GD2's boil rate and trades nothing with rock; surface history uses today's air at every date.
- The kernel's "world at this date" is not yet gas by gas; frozen gases are not written as facts.
- A world under a swollen giant reads 4,000 to 10,000 K under tens of thousands of bar of steam: that is what the steam fit
  gives at the end of its range, for the short while the star is that bright.
- Stand-ins are in the fudge register: AG1-*, AG2-*, AG4-first-form.
