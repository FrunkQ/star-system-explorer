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

- **Seas dissolve gas**, each by its own constant: `sse.ocean.gas_in_hot_water` (Fernández-Prini et al. 2003: hydrogen, helium,
  nitrogen, oxygen, argon, methane, both carbon oxides, hydrogen sulphide) or `gas_in_cool_water` (Sander 2015: ammonia, sulphur
  dioxide), rows `chemical.henry_in_water`, then one law for what stays aloft, `sea_holds_gas`. It took the place of
  `sea_holds_carbon`. Checks: Earth's sea holds half a per cent of its nitrogen; ammonia all but goes into it; hydrogen under
  100 bar over 30 oceans loses 6 per cent. So hydrogen and nitrogen are not what a deep sea hides; carbon dioxide and ammonia are.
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

Every world of the same survey (`grown_air_tests`, run by hand), airless and deep included, with formation's settled soot change
under it:

| Air today | Main | First form | Now, with every gas dissolving and small stars staying harsh |
|---|---|---|---|
| all worlds | 2,199 | 2,178 | 2,178 |
| airless | 1,975 | 693 | 756 |
| thin, under 6 mbar | 0 | 171 | 215 |
| moderate, to 10 bar | 0 | 208 | 260 |
| thick, to 100 bar | 0 | 215 | 198 |
| crushing, over 100 bar | 0 | 662 | 580 |
| deep | 224 | 229 | 169 |
| liquid sea | 0 | 719 | 622 |

Crushing air still leads the worlds with any. Its middle world has 304 bar (555 in the first form) and 71 have over 1,000 (167);
nitrogen leads in 276 and hydrogen in 270. 555 of the 580 lie over more than 30 oceans: they formed about half ice.

### Why so much crushing air

The first form's worlds with a part of what they are born with cut to a hundredth (`SURVEY_ICES`, `SURVEY_SOOT`, `SURVEY_GAS`):

| Cut | Over 100 bar, not deep |
|---|---|
| nothing | 662 |
| water and ices to a tenth | 479 |
| water and ices | 419 |
| solid carbon | 618 |
| both | 198, of which hydrogen leads 191 |

So about 70 per cent is what formation leaves a small world: ice and solid carbon together. A hundredth of the ice is still 5 to
15 oceans on many of them.

### Mild worlds

3 of 2,178 had 0 to 100 °C and under 10 bar in the first form, 1 has now (round a star of 1.46 Suns); main had none. No cut
raises it. They are lost earlier: only 28 are rocky worlds of
0.3 to 5 Earth masses in 0.3 to 1.8 of Earth's light (13 round M stars, 4 K, 8 G, 3 F or A). 11 of those are airless today. Formation makes too few planets round
red stars (its own thread's finding), so this count is read for each star type and no law here is changed to raise it.

### Hydrogen

Middle world of each group, bar, before small stars stayed harsh and after:

| Earth masses | Light, Earth 1 | Caught | Made by rusting iron | Today, before | Today, after |
|---|---|---|---|---|---|
| 0.3 to 1 | over 1.8 | 34 | 0 | 0 | 0 |
| 0.3 to 1 | 0.02 to 0.3 | 22 | 42 | 5 | 0 |
| 0.3 to 1 | under 0.02 | 11 | 33 | 51 | 40 |
| 1 to 3 | over 1.8 | 2,020 | 0 | 0 | 0 |
| 1 to 3 | 0.3 to 1.8 | 201 | 0 | 73 | 72 |
| 1 to 3 | 0.02 to 0.3 | 283 | 69 | 284 | 212 |
| 1 to 3 | under 0.02 | 340 | 86 | 444 | 422 |

Cold worlds keep it, as Mol Lous et al. 2022 find for 1 to 10 Earth masses beyond about 2 au. Every star's hard light used to
fade as the Sun's does; now a star's age is read against how slowly its outer layer churns (`sse.activity.age_as_the_sun`).
Proxima Centauri comes out 1.6 times its measured value, TRAPPIST-1 0.6 times.

## Checks

- **One check replaced, by Alex's choice** (card, 27 Dec 2026 23:14 UTC). `early_tests` asked that a very wet Earth breathe out
  more carbon monoxide than dioxide. That held only while the rock never rusted. The new
  `breath_and_mantle_agree_and_water_rusts_the_mantle` asks that the gas and the melt agree and that more water rusts the
  mantle more: 0.01, 1, 2 and 4.3 oceans end at IW+0.19, +0.88, +1.18 and +1.56, with carbon monoxide's share 0.78, 0.61, 0.53
  and 0.42.
- **Four checks updated, by Alex's choice** (card, 28 Dec 2026 00:09 UTC, "Update all four as listed"):
  - A companion's worlds are lit by their own star: now asked of a world's warmth with no air, same limits (it read 126 K before,
    471 K under its new air, limit 248).
  - Two ways of ageing a star agree on its world: now asked of its warmth with no air, same 5 K (3.5 K apart before, 5.2 now, of
    which starlight is 3.1 and vapour the rest).
  - A GM's 5 per cent on bare warmth: no world past it, now but for one with a sea, whose vapour adds to it (7.3 per cent on one).
  - A water and ammonia sea: at 2 AU, was 2.5; same limits. The old greenhouse went by weight alone and held it at 191 K; its
    nitrogen and oxygen hold it at 163.
- **A warmth that always settles.** A sea drinks more gas when cold, so more warmth can mean less air. The rounds could swing
  between two warmths up to 20 K apart and stop on either. They now close in on the one between, and never step over the first
  warmth that holds (`a_sea_that_drinks_its_air_comes_to_one_warmth`: 7 of 576 seas wrong on the old code, none now).
- **Speed**, one build, 90 worlds: 17.9 ms a world and 94 at worst before, 6.4 and 18.5 after. The list form of a block now
  runs when the block has checks and every input passes them; it used to go one place at a time.
- **Kernel size**: 23.39 MiB, 1.61 under the limit.
- **Colour through a gas** (`sse-light`): hydrogen's pair rows are infrared only, and a light sum in visible colours asked for
  them. Rows outside the asked colours are now skipped, and a gas with none there is noted as not looked up.

## Left out, on purpose

- Loss by the fastest molecules alone (Jeans), sulphur and noble gases, carbon monoxide turning to dioxide in wet air (AG5):
  carbon monoxide airs last too long until then.
- Steam leaking over a cool sea: its cold trap is taken as perfect.
- Oxygen dragged from steam is counted as taken by the rock.
- A look ahead keeps GD2's boil rate and trades nothing with rock; surface history uses today's air at every date.
- The kernel's "world at this date" is not yet gas by gas; frozen gases are not written as facts.
- A world under a swollen giant reads 4,000 to 10,000 K under tens of thousands of bar of steam: that is what the steam fit
  gives at the end of its range, for the short while the star is that bright.
- Impacts that strip air or bring it: nothing yet links a system's leftover bodies to what hits a world.
- Ammonia in a sea does not yet lower where that sea freezes; stars have no spin history.
- Stand-ins are in the fudge register: AG1-*, AG2-*, AG4-first-form.
