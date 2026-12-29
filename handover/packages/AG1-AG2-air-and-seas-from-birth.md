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

## Twins of our own planets (28 Dec 2026)

A first look at the design's acceptance test (section 12A), `twin_tests.rs`, run by hand. Earth, Venus and Mars are each grown
fifty times: their mass, distance, the Sun and 4.567 billion years are given, and four causes are spread over their published
ranges, set before the first run and not touched since. Water 1.5 to 11 oceans in all (Mars 100 to 500 ppm of its mass); carbon 100 to
530 ppm of the rock; finished at 30 to 127 million years (Mars 2 to 10); heat in the rock within a fifth. Venus's causes are not
known, so it has Earth's. No life. Measured share of light thrown back; the 0.3 every grown world is given moves Earth and Mars little.

| 50 histories of each | Pressure, bar: least, middle, most | Warmth, K: least, middle, most | Sea, oceans | Measured |
|---|---|---|---|---|
| Earth | 82, 310, 735 | 496, 612, 679 | liquid in all 50; 1.1 to 8.9 | 1 bar, 288 K, 1 |
| Venus | 0, 225, 564 | 226, 828, 1,290 | none in all 50 | 92 bar, 737 K, none |
| Mars | 0.08, 0.24, 0.74 | 223, 233, 248 | frozen in all 50; 0.03 to 0.17 | 0.006 bar, about 215 K, frozen |

**None of the fifty Earths ends like Earth.** What is right: Earth keeps a liquid sea at every date asked, under the young Sun too;
Venus always loses its sea; Mars always loses its first thick air and freezes. What is wrong, by gas, middle Earth: 190 bar of
carbon dioxide aloft, 100 of carbon monoxide, 14 of nitrogen.

Each likely cause was tried by itself on Earth (`TWIN_ASK`):

| Change | Middle pressure | Middle warmth |
|---|---|---|
| none | 310 bar | 612 K |
| carbon monoxide burnt to dioxide by its water | 374 | 625 |
| one ocean left on top | 282 | 605 |
| both | 369 | 624 |

So neither is what holds it up. The crust is: it fills at about 100 to 190 bar of carbon dioxide and gives back as much as it
takes, and nothing carries carbon on down into the mantle, as Earth's sinking plates do. Three steps are missing, in this order:

1. Carbon, and water, carried down into the mantle and breathed out again by volcanoes.
2. Carbon monoxide burnt by water (AG5). It makes up a third of the middle Earth's air.
3. Nitrogen: a new world breathes out some 14 bar, when all of the silicate Earth's comes to about 3 to 6. A birth share, not a loss.

Mars's air comes back out of its rock after the first is lost, and nothing then takes it: the same crust.

### The same twins with carbon in the mantle (28 Dec 2026)

Six causes were added, each from published work, none set to fit: carbon frozen into the rock at birth; plates that carry it
down where a world's own heat, sea and mass let plates move, and a still lid where they do not; sea floor that takes up carbon;
melt that carries only what the rock's oxygen allows; starlight that splits water, which burns carbon monoxide; and less nitrogen
in a dry world's building blocks. 50 histories each, at today's age and the planet's own reflectivity:

| Twin | Pressure, bar (least, middle, most) | Warmth, K | Sea | Against the real one |
|---|---|---|---|---|
| Earth | 1.29, 127, 974 | 290 to 1,170 | liquid in 47 | 19 of 50 at 1.3 to 5 bar and 290 to 350 K with a sea; none before |
| Venus | 24, 327, 785 | 416 to 1,060 | none | 92 bar and 737 K are inside, near the low end: 4 of 50 at or under 92 |
| Mars | 0.75, 1.12, 1.89 | 248 to 268 | frozen | about 0.006 bar: far too thick |

- Hot Earths stay hot. Foley's plates slow as the ground warms, and sea floor can only take what new basalt there is, so a thick
  start is not always drawn down. He finds the same.
- Venus was given Earth's range of carbon.
- **Mars erupts for too long.** Its air is stripped to about 0.02 bar by 0.5 billion years, then volcanoes give back about 0.3
  bar by 1 billion years and 0.8 more since. Published models of Mars (Morschhauser et al. 2011, as quoted by Amerstorfer et al.
  2019, arXiv 1911.02796) give about 0.75 bar before 4.1 billion years ago, when sunlight strips it, 0.25 bar up to 3.7, and 0.02
  up to 2. Lava carried a fixed tenth of the heat at every age then.

### The twins again with lava from the heat engine (28 Dec 2026)

The fixed tenth is gone. The kernel asks the heat engine (`sse_surface::envelope`) for each grown world's history of melting, and
the air ages with that (`sse_formation::early::Inside`); no second history, and nothing corrected for. Today's twins, 50 each:

| Twin | Pressure, bar (least, middle, most) | Warmth, K | Sea |
|---|---|---|---|
| Earth | 1.29, 124, 1,030 | 290 to 1,180 | liquid in 48; 20 of 50 at 1 to 10 bar and under 373 K with a sea |
| Venus | 86, 387, 834 | 701 to 1,070 | none; 1 of 50 at or under 92 bar |
| Mars | 1.32, 2.32, 3.36 | 255 to 274 | thawed in 26 |

Mars is thicker than before, not thinner. The heat engine's Mars has the right shape, melting hard early and dying away, but far too
much of it: 738 km of melt in all and a crust 240 km thick, against about 50 km measured, with 40 per cent of the melt after the
first billion years. `handover/status/heat-flow.md` lists that Mars as open already (mantle near 2,000 K, crust 250 km). It is
that engine's fault to put right, so it stands here as it comes out.

**The survey again**, the same 2,178 worlds, before and after the mantle step: crushing air (over 100 bar) 580 to 497, which is
26.6 to 22.8 per cent; airless 756 to 581; mild (0 to 100 C, under 10 bar) 1 to 24. The mild ones are not to be trusted yet: 18
of 24 are under 0.3 Earth masses, 23 are nearly pure carbon dioxide, and one has a sea. That is the same late lava as Mars's.

**The last survey**, with lava from the heat engine and ammonia's lines (28 Dec 2026), the same 2,178 worlds:

| Air today | With the mantle step | Now |
|---|---|---|
| airless | 581 | 664 |
| thin, under 6 mbar | 291 | 264 |
| moderate, to 10 bar | 374 | 311 |
| thick, to 100 bar | 261 | 266 |
| crushing, over 100 bar | 497 | 499 |
| deep | 174 | 174 |
| liquid sea | 544 | 552 |
| mild: 0 to 100 C, 6 mbar to 10 bar | 24 | 12 |

Half the mild worlds went, mostly small ones that a fixed tenth of the heat had kept in gas. Of the 12 left, 10 are under 0.3 Earth
masses. Crushing air is still 22.9 per cent of worlds: 473 of the 499 lie over more than 30 oceans, and hydrogen leads in 329.

**What Mars could lose, by published rates.** Loss of hot atoms and ions since 4.1 billion years ago: about 0.4 bar
(Lichtenegger et al. 2021, arXiv 2105.09789), up to 0.8 by MAVEN's rates run back (Jakosky et al. 2018, abstract only). Impacts
in the late bombardment: 0.15 bar, or 0.4 to 1 with kinder assumptions (Lammer et al. 2015, arXiv 1506.06569); de Niem et al.
2012 (abstract) find impacts bring more than they take. Neither removes lava's gas that comes out after the bombardment.

**Ammonia, carbon monoxide, sulphur dioxide and hydrogen sulphide hold heat by their own lines** (28 Dec 2026). HITRAN's lines
became two numbers for each of the ten bands the pairs already use (`scripts/line_rows.py`, `AG1-data/lines.csv`), read by one new
block, `sse.gas.line_band_depth`. Held to the same lines summed one by one (`AG1-data/lines-summed.py`), ground warmth in K:

| Air (rest oxygen) | Bare | Line by line | Ten bands |
|---|---|---|---|
| 10 parts a million of ammonia, 1 bar | 255 | 266.2 | 267.5 |
| 0.1 per cent of ammonia, 1 bar | 255 | 314.9 | 321.3 |
| 10 per cent of ammonia, 1 bar | 200 | 319.3 | 338.3 |
| carbon monoxide, 10 bar | 255 | 255.4 | 256.0 |
| 100 parts a million of sulphur dioxide, 1 bar | 255 | 268.3 | 267.4 |
| 1 per cent of hydrogen sulphide, 1 bar | 255 | 269.0 | 264.4 |

Uncertain past 500 K, where hot gas's faint lines are missing (fudge row AG1-gases-with-no-infrared).

**A check on thick air:** Venus with its measured air and reflectivity (0.76) comes out at 734 K; about 735 is measured.

## Worlds from a pack, by hand or from SSE3

The Solar System and SSE3's fifteen example saves, opened before and after: 715 bodies, 164 with a stated air. **No stated fact
moves.** Warmth, where the save does not fix it, moves on 137 of 429 worlds, by over 20 K on 36, because it now goes by which
gases the air is made of (list: project files, `sse4/air-that-ages/worlds-that-move-2026-12-28.txt`). Mars comes out nearer to SSE3's own figure, Titan further (109 K, was 98; its haze is not modelled). Erid was 603 K, now 507; Adrian was 483, now 385.

## Faults found by it, both put right

- **A grown system's stars were written at their age in seconds, read as millions of years**: dead white dwarfs. It was in the
  first commit. The kernel's recorded results failed on it from the start and were put down to the change of air without being read.
  `a_grown_systems_stars_are_written_at_its_age` goes red on it. The survey above does not read those figures: run again, all 2,178 rows are the same.
  The checks for companion worlds and a GM's factor were changed while it was in; asked again their old way without it, both
  still fail, so both changes stand (a companion's world at 1,237 K under its own air; 5.8 per cent past bare on a wet one).
- **A stated air over a sea of methane had its methane counted twice**: SSE3's Titan came out at 145 K with no sea. An air that
  names its sea's gas now holds what it states, and a sea adds no more vapour than weighs as much as the air
  (`a_stated_air_holds_the_vapour_it_states`).

## What a person will see (for the pull request)

- Worlds you generate now have an air and seas of their own, worked out from their birth: what gases they hold, how thick, and how
  warm. Before, nearly every one was airless (1,975 of 2,199); now just under a third are.
- Many are harsh. Thick, crushing air is common, most of all far from the star. A mild world with air is rare: 12 in 2,178,
  nearly all of them small.
- Small worlds close to their star lose their air. Seas hold gas, freeze or boil away as they should.
- A generated world with Earth's size, light and water now often turns out like Earth: 20 of 50 end between 1 and 10 bar with a
  liquid sea. One like Venus ends hot and crushed, usually thicker than Venus itself. One like Mars keeps too much air, 1.3 to 3.4
  bar, because its volcanoes run on too long; that is known and is the next thing to put right.
- Worlds from packs, SSE3 saves and worlds made by hand keep the air you or the pack gave them, to the digit. If you did not set
  a temperature, the one shown can move, because it now depends on which gases the air is made of.
- Systems already added to a saved universe keep what was written then. Growing the same seed again gives the new air.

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
- **One check follows each world's own air, by Alex's choice** (card, 28 Dec 2026 11:02 UTC: Pluto's trace of air may count; 11:02,
  in the project chat: "make general rather than specific fixes - so all similar planets are treated similarly"). A GM's factor now
  has to bring every unmeasured Sol world to its bare warmth times the factor, plus what its own stated air holds in there. That is
  nothing where there is no air, so the limit stays a billionth part for all of them and no world is named. Measured worlds are
  told by their stated temperature, not by a list of names.
- **A warmth that always settles.** A sea drinks more gas when cold, so more warmth can mean less air. The rounds could swing
  between two warmths up to 20 K apart and stop on either. They now close in on the one between, and never step over the first
  warmth that holds (`a_sea_that_drinks_its_air_comes_to_one_warmth`: 7 of 576 seas wrong on the old code, none now).
- **Speed**, one build, 90 worlds: 17.9 ms a world and 94 at worst before, 6.4 and 18.5 after. The list form of a block now
  runs when the block has checks and every input passes them; it used to go one place at a time.
- **Speed with lava from the heat engine** (28 Dec 2026): that engine now runs once more for each rocky world a system is made with.
  Six Sun-like systems took 0.75 to 3.8 s to make natively, 0.25 s longer on average than without it (0.64 s at most).
- **The last full round** (28 Dec 2026, on commit 55b79998f): surface 244 pass; engine 758 pass, 3 fail; formation 96 pass, 2 fail;
  life 130 pass, 1 fails; time 113 pass, 3 fail. All but two of the failures are saved answers, to be recorded once on newest
  main. The two: orbits crossed in one made system of 100, because `planet_spec` counted a giant's gas twice when it ages (older
  than this work, put right by the formation thread); and Pluto, whose trace of carbon monoxide now warms it by 1.2 millionths of
  a degree (2e-12 with that gas taken out), where a check held it as airless to a billionth part.
- **Kernel size**: 21.86 MiB on 28 Dec 2026 with everything here and main at bbfb34a15 under it, 3.14 under the limit (23.39 before that main was joined).
- **Colour through a gas** (`sse-light`): hydrogen's pair rows are infrared only, and a light sum in visible colours asked for
  them. Rows outside the asked colours are now skipped, and a gas with none there is noted as not looked up.

## Joined with the surface's blocks and the real ground's craters (28 Dec 2026)

One pull request carries the three. Saved answers were recorded once with everything in, and every line that moved was read.
- **contract.jsonl, against the surface piece:** 124, 125, 127, 291 to 294, 321, 323 to 325, 330, 352, 353 and 366 are made worlds
  under their own air: warmer or wetter ground, some thin hydrogen envelopes gone, less hydrogen breathed out. 161, 173, 177 and 178
  are the real ground's, craters worn by the impacts that fell.
- **Areas:** climate 4, small-bodies 3 and 16, world-stack 3 are the air. Ground, groundworks, landforms, launch and living are the craters.
  Engine 16 and 20 to 24 are one crater kept with its wear, and the state hashes after it.
- **Formation:** less hydrogen in what young mantles breathe out, and six envelopes stripped that were kept. **Life:** about 1% more of
  one early gas. **Time:** its manifest and first event name the worlds, whose air changed.
- **A fault found by reading them:** `sse-light` could not read a gas known only over bands of heat (the new ammonia rows), so any light
  sum that asked for that gas failed. Such a row is skipped there now, and `every_gas_on_the_sheet_reads` holds it.
- **A second one, found by the full run:** with helium absent, hydrogen in visible colours no longer said that it takes light only beside a
  gas that is not there, because its infrared pairs were counted. Only rows that reach the colours asked for are weighed now.
- **The full round on the joined work:** every crate passes; the engine 801 and that one, which passes since.
- **Figures typed into the laws** (air's heat capacity, water's molar mass, today's sunlight, air's molar mass) come from the sheet now. Air's
  heat capacity goes from 1005 to the sheet's 1004, so the made worlds were recorded once more: the same lines, moved by thousandths or less.
- **The craters' new law** is the block `sse.crater.creep_done`, as the surface's other crater laws are.

## Left out, on purpose

- Loss by the fastest molecules alone (Jeans), sulphur and noble gases, the rest of sunlight's chemistry between gases (AG5).
- Steam leaking over a cool sea: its cold trap is taken as perfect.
- Oxygen dragged from steam is counted as taken by the rock.
- A look ahead keeps GD2's boil rate and trades nothing with rock; surface history uses today's air at every date.
- The kernel's "world at this date" is not yet gas by gas; frozen gases are not written as facts.
- A world under a swollen giant reads 4,000 to 10,000 K under tens of thousands of bar of steam: that is what the steam fit
  gives at the end of its range, for the short while the star is that bright.
- **Still open after the last survey:** impacts and slow losses (published rates above); the heat engine's Mars, which melts too much
  for too long; Venus at the low edge of its twins' range; and the share of crushing air on worlds that formed half ice.
- Hot gas's faint lines past 500 K, and haze.
- The heat engine's history is taken once, under no air (fudge row AG4-lava-from-the-heat-engine).
- Impacts that strip air or bring it: nothing yet links a system's leftover bodies to what hits a world.
- Ammonia in a sea does not yet lower where that sea freezes; stars have no spin history.
- Stand-ins are in the fudge register: AG1-*, AG2-*, AG4-*.

## Where a newcomer starts on what comes next (29 Dec 2026)

All of the above is on main (PR 1435, carried by PR 1439, dbb41cdb6). The two next jobs are separate, each for its own thread.

**1. Impacts that strip air or bring it** (design sections with [E1] and [E7], block names `sse.escape.impact` and the impacts rows
of its two tables). Read this log's "What Mars could lose, by published rates" first.

- *The missing link comes first.* Every world's craters are drawn from the Moon's own history: `ImpactHistory::lunar()`, asked in
  `crates/sse-surface/src/survey.rs` and `frames.rs`. Its `spikes` (a chronicle's bombardments) are always empty in the app. A
  system's leftover bodies are worked out in `crates/sse-formation/src/leftovers.rs` (`leftovers`) and reach neither. So: leftovers
  to hits on each world by date, size and speed, once, and both the craters and the air read that one history. Changing the crater
  side moves goldens; the core lane decides when.
- *Then the air.* Losses are gathered in `crates/sse-air/src/march.rs`: `rates` for what goes steadily, `moved` for what goes at a
  stroke (the star's shed wind is taken there as a mass between two dates, the nearest model for a hit), `fine` for how short a
  step must be. Formation (`early.rs`) and the look ahead (`sse-time/src/worlds.rs`) both run that one march, so it is built once.
  Laws go in formula blocks; what a hit brings needs the makeup of the body, not only its mass.
- *Judge it* by the twins and the 2,178-world survey, before and after. Published figures disagree on even the sign for Mars, so
  give the spread; never tune to a mild count. Neither removes gas that lava gives back after the bombardment.

**2. The heat engine's Mars** (a heat job; change nothing in the air). A grown Mars keeps 1.3 to 3.4 bar because it melts 738 km of
rock in all and builds a crust 240 km thick, against about 50 km measured, with 40 per cent of the melt after the first billion
years.

- Start with `handover/status/heat-flow.md`, its numbered links 1 to 5: the steady lid from day one and the dry mantle a hundred
  times stiffer keep the mantle near 2,000 K. The links were set with each other in place, so none can be mended alone, and the
  date Mars's field dies rests on them (`core_tests`): chase that to its cause, do not move its range.
- The code is `core_history` in `crates/sse-surface/src/core.rs`; the air reads it through `bare_insides` in
  `crates/sse-kernel/src/adopt.rs` (fudge row AG4-lava-from-the-heat-engine).
- Judge it by crust, melt by date and mantle warmth against the published Mars; the air then follows. The twins print all three
  worlds' air: `cargo test --release -p sse-surface twins_of_our_own_planets -- --ignored --nocapture`.

**Either job:** time a landing before the push (see the lesson at the foot of this log).

## The first online run of the shared pull request (28 Dec 2026)

- **A slowness of our own, fixed.** Planning a landing on Venus took 4.4 s natively against main's 2.3 s (5 to 7 s in the browser), so buttons that wait on the kernel came late (`base-afloat`, `players-ships`). `sse.heat.flow_between` was asked once for each 25-million-year step of each crater's life. It is now run down the whole list at once (`laws::heat_through`, `Law::run_many`), and today's crater making is worked out once a field, not once a crater: 2.5 s, every answer the same to the byte.
- **Three screen checks that stood on the old ground.** The dam's check stood west of the wall; the valley now found has its lake to the east, so it takes the side from the way the wall bows (`groundworks`). Adrian's green was read off one 24-pixel spot, which fell on a dark red streak once its weather moved; the same limit is now held over the middle of the globe, and still fails with the weather off (`pack-systems`). The Mars base's names were asked for wherever the party happened to face, and main failed it too; the party now turns to the base (`base-maker`).
- Lesson: a law that replaces plain arithmetic inside a loop over craters needs timing on a cratered world, natively, before the push (`sse ask` with a `plan_descent` on Venus).
- **Reading the ground after a landing on Earth** took 24 s in the browser and 15.8 s natively. Each neighbouring tile worked out the same cells of small craters again: an atlas now keeps each cell's craters (`Atlas::cell_craters`), a height reader takes kept tile features, and a crater is asked where it is before how old it is. 14.5 s, every answer the same. Most of what is left is `small_craters`' search for how far back creep has worn a crater, mended apart by the crater wear's own thread.
