# GD2: seas boil, steam leaks, air goes, plants burn (26 Dec 2026)

Asked by: Alex, 26 Dec 13:58 to 14:03 UTC, with GD1: "vegetation dies, then oceans dissappear then atmopshere", and "the
fires wont last long either - so it needs to not be fully simulated - that woukld likley take a "frame"". GD1 drew one
date's star over a world whose sea was there or not. This gives every world its own accounts of both.

**Now.** Every world of a look ahead with a sea or air on its record keeps accounts of them, moons too.
- `sse-time/src/worlds.rs` runs over the finished ageing and posts dated transfers in the engine's own books
  (`sse_resolve::Books`): `boil`, `rain`, `leak` (hydrogen to the system's `gas`), `rust` (its oxygen to the world's `rock`),
  `strip` (to `gas`). Units of 1e12 kg; what leaves one account reaches the other to the unit.
- Five new blocks carry the laws: `sse.climate.sea_boil_rate`, `sse.climate.steam_ground_temperature`,
  `sse.activity.xuv_share`, `sse.atmosphere.energy_limited_loss`, `sse.atmosphere.wind_stripped`. How the sum is kept is in
  `packs/base-time/pack.json` `time.worlds`; a stack without it keeps no accounts.
- The run gains the steps the sea falls between (its own are hundreds of millions of years apart), and the events
  `seas_dry`, `steam_lost`, `air_lost`. Each step says each world's `sea_left`, `air_left` and `steam_pa`.
- A look ahead that is kept writes its books as one derived event, `books.page`, in a form any level of the engine can use
  (`SSE4-one-engine-interface.md`). A replay writes the same one.
- `read_living_cover` takes the sea, air and steam left. Plants go at 324 K of ground, long before the sea has fallen enough
  to see, and it says whether they burn: heat killed them and the air holds the 16% of oxygen a fire needs.
- The ground view (`renderer/src/ground-then.ts`): the sea stands lower and its bed comes out; the air thins; steam closes
  over as cloud, up to a sky of a hundred bars and more; bare ground past red heat lights the deck above it and the
  meter reads by it. On the one step at which plants have just died they stand charred, with flames and smoke
  (`gpu-fire.ts`), presentation only.
- Words come from the events: "Oceans begin to boil", "Oceans gone", "Steam lost to space", "Air lost".

**Ixora under Varrow** (`ground-ages.mjs --gyr 45`, 193 steps): the sea starts to boil at 4.600 Gyr. Step 2 is the fire at
340 K; 3 is 373 K under broken cloud; 5 has 85% of the sea, 8 has 40%; 11 is dry at 1,695 K, everything glowing. The
steam is gone by 6.5 Gyr, Varrow leaves the main sequence at 8.86 and swells from 9.32, and the air goes at 10.2 Gyr with the star's
outer layers. Shore: `--at=-11.93343,24.58686,117 --time dawn --pitch 2`; the falling sea is best from `--eye 60 --pitch=-4`.

**Faults found on the way, fixed for every world.** Glowing ground was drawn white, because the camera's meter took no
notice of its light. A bright strip stood at the horizon under a closed deck.

**Stand-ins**, each a row in the fudge register: GD2-sea-boils, GD2-air-leaks, GD2-plants-heat, GD2-kept-accounts,
GD2-steam-sky, GD2-fire. GD1's three (sea at a date, air at a date, plants' heat) are closed or replaced.

**Not in it.** A kept look ahead does not yet change the world's own page: its sea and air there are still those it was
made with (GD2-kept-accounts, for the worlds step of the engine). A white dwarf's world does not freeze its last air,
because it has none by then; a farther world might, and does not.

**Goldens.** `time.json`: the head and manifest only, because the request holds the time settings and those gained a block; the run's
own digest has not moved. `areas/living.jsonl`: the new answers. The core golden has not moved.

**Checks.** `worlds_tests.rs` (the fall by hand, nothing lost to the unit, half steps land on the same dates, nothing else of
a run changes, a replay reaches the same head); `living_tests.rs`; `world-then.test.ts`, `ground-then.test.ts`;
`tests/ui/ground-ages.e2e.mjs`, its True part on the PC's list. Looked at in the cloud's software True: trees are not drawn
there, so the PC's look is owed. Pictures: project files `sse4/handover-screens/GD2-screens/`.
