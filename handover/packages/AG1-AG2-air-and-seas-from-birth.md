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

- **Seas dissolve carbon dioxide** (`sea_holds_carbon`, its own commit): Henry's law by Carroll et al. 1991, levelling off at
  4.5 molecules in a hundred. Before it, a drowned world held all of its carbon dioxide overhead.

- **Gases that hold heat only as they collide** (`crates/sse-air/src/pairs.rs`). Nitrogen, hydrogen and methane in pairs, from
  HITRAN's tables, now rows on the data sheet (`scripts/pair_rows.py`, `AG1-data/pairs.csv`). Ten bands, each shedding heat from
  the level where the air above it clears (`clear_level`); nothing is fitted. A haze-free Titan comes out at 104 K where McKay
  et al. 1991 give 103. The bands are checked against the whole curves summed colour by colour (`AG1-data/pairs-summed.py`).
  Before it, methane's strength had been set on Titan and nitrogen did nothing; the typed strength for hydrogen is gone.
- **A sea of any liquid gives its own vapour**, by the law a sea of water does (`vapour_column` takes the liquid's latent heat).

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

Not a result yet. Crushing air (over 100 bar) still leads, and formation's law for ice is about to change; this table is
repeated on that before any golden is recorded. Every world of the same survey, airless and deep included:

| Air today | Before | Carbon, rock | Carbon, ices, dissolving seas |
|---|---|---|---|
| all worlds | 2,199 | 2,178 | 2,185 |
| airless | 1,975 | 685 | 675 |
| thin | 0 | 173 | 184 |
| moderate | 0 | 261 | 283 |
| thick | 0 | 112 | 124 |
| crushing, over 100 bar | 0 | 719 | 702 |
| deep | 224 | 228 | 217 |
| liquid sea | 0 | 760 | 668 |
| 0 to 100 °C with air | not counted | 33 | 81 |

The middle and last columns differ in formation's ices as well as in the dissolving seas. With the ices the same, the seas took
the middle crushing world from 3,447 to 862 bar and those over 1,000 bar from 537 to 316. 661 of the 702 lie over more than
30 oceans: what is left overhead is mostly hydrogen and nitrogen from worlds that formed very icy.

## Checks

- **One check replaced, by Alex's choice** (card, 27 Dec 2026 23:14 UTC). `early_tests` asked that a very wet Earth breathe out
  more carbon monoxide than dioxide. That held only while the rock never rusted. The new
  `breath_and_mantle_agree_and_water_rusts_the_mantle` asks that the gas and the melt agree and that more water rusts the
  mantle more: 0.01, 1, 2 and 4.3 oceans end at IW+0.19, +0.88, +1.18 and +1.56, with carbon monoxide's share 0.78, 0.61, 0.53
  and 0.42.
- **Speed**: 2.2 ms a world in release, 9.7 ms at worst, before seas dissolved anything. To be measured again.
- **Full kernel run before the last edits**: 713 pass, 9 fail. See the status file for the ones still open.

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
