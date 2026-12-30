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
- **One system** (Alex, 21:10: "DO NOT LET US HAVE repetition. Build one system to support all"). The light at which a sea starts to boil
  was kept in three places and is one block by the world's mass, `sse.early.runaway_limit` (Kopparapu 2014), read by
  formation, the clock and the boil itself. A star's hard light goes by its age, its surface gravity (a swollen giant gives
  off little) or its own heat where that is more (a new white dwarf is all hard light: `sse.light.share_below`). It lifts
  the steam's hydrogen first, and what is left over sheds dry air too (`sse.atmosphere.light_driven_loss`, transfer `shed`).
  Whether an air carries a fire is `sse.life.fire_spread`. Nothing here knows Ixora or Earth by name.
- **The picture is handed the air.** `read_living_cover` with a date answers the pressure, each gas's share and the ground's
  warmth; `ground-then.ts` only holds the steam to what the light tables follow. There is no "air is gone" switch: at no
  pressure there is nothing to scatter, and the stars come out.
- **The shell a dying star throws off** is the space view's own (`shellCloud`, the Light mechanism), taken from where the world
  stands into a cube and read behind the air as the sky's dome is (`shellOver`, `gpu-surface.ts` `shellSky`). Its light falls
  on the ground and the camera's meter reads it.
- **The star boils on the clock** from the ground as it does from space. In a look ahead a swollen star's cells live 1.4 s
  each and the page says how much of the star's time that is. A star that fills the view has its face drawn as from space
  (`faceDim`), where the ground's exposure burnt it white.
- The run gains the steps the sea falls between (its own are hundreds of millions of years apart), and the events
  `seas_dry`, `steam_lost`, `air_lost`. Each step says each world's `sea_left`, `air_left` and `steam_pa`.
- A look ahead that is kept writes its books as one derived event, `books.page`, in a form any level of the engine can use
  (`SSE4-one-engine-interface.md`). A replay writes the same one.
- `read_living_cover` takes the sea, air and steam left. Plants go at 324 K of ground, long before the sea has fallen enough
  to see, and it says whether they burn: heat killed them and the air still carries a fire.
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
notice of its light. A bright strip stood at the horizon under a closed deck. Dark bars lay across flat ground where finer
tiles met coarser ones (`groundAtLevel`). "Find a shore" could stop in the shallows (`toWatersEdge`). A date asked for before
the near ground had landed kept today's sea on it, because the late tiles were laid for the old date. The night's
stars kept the brightness of the date they were first drawn at (against a star then a million times brighter or dimmer), and
showed through a giant's disc.

**Stand-ins**, each a row in the fudge register: GD2-sea-boils, GD2-air-leaks, GD2-plants-heat, GD2-kept-accounts,
GD2-steam-sky, GD2-fire. A black body's glow overstates a Sun-like star's own share below 120 nm. GD1's three (sea at a date, air at a date, plants' heat) are closed or replaced.

**Still worked out twice, on purpose.** Formation decides which young worlds keep their first hydrogen with its own hard light
curve (`early.rs` `xuv_fluence`, Jackson 2012) and a loss summed over a billion years (`sse.atmosphere.envelope_loss`). Joining
them moves every grown world and the core golden, so it goes with "air that ages" (AG1, AG2), which Alex said yes to at 21:26.
`diffusion_limited_escape` is one block that life and this both call. `atmos.rs` `escape_flux` keeps a limit of its own, with
a number no paper read supports (the reference check, 26 Dec); it goes the same way.

**The film from the ground, 27 Dec.** A moving sea kept the picture from ever coming to rest, so no film picture had its edges
smoothed: while a film steps the clocks nothing moves between its pictures, and each rests (`ground-ages.mjs --sharp`). The
ground was laid again only for a thousandth of the sea, metres of depth, so a beach lost its sea in one jump: it is now a few
centimetres. The stars and a dying star's cloud stopped at the level line while the land's far edge stands below it, a dark
strip: all the sky now ends where the star's disc does (`overLand`).

**The giant's edge, 27 Dec.** The ground's sky cut a swollen star to a circle, though its own cells lift and drop its edge
(`star.ts` `lumps`): where it dropped, a flat sliver stood in the sky. The face now brings its own edge and the glow round it,
the same picture as from space (`starFaceTexels`, `round`; `star-face-edge.test.ts`). The sea is laid to a millionth.

**Filming a sea that leaves.** Ixora's sea starts to fall at 4,615.7227 million years and is off a beach 14,000 years later,
just before step 1. `--between "0-1*150^0.0002,1-2*100"` gives that slide about 70 pictures; `^0.5` gave it none.

**The dwarf takes a colour, 28 Dec (for the film only).** `ground-ages.mjs --falls <Gyr>` gives the film's own Varrow a belt of
0.05 Earth masses, stirred at that age of the star, and puts the gas step into the surface colour flow, both as the page reads
its packs: nothing of it ships. Seed "lantern", stirred at 14.2 billion years: the dwarf and the whole shore go from orange to
blue-green, are grey-green a billion years on, and orange again by 19.6. Looked at in the cloud's software True.

**A dark band on a coast's sea from high up, 29 Dec (seen at Kennedy, RTX 4070).** The near water stopped at the near patch,
6 km out, while the finest ground setting bakes ground to 9.7 km. Between the two the coarser sheet lies under the baked
ground with its water, so the bare sea floor showed, square corners and all. The near water now runs as far as the baked ground
(`nearSea`), with the coarser patch's depths past the near one. The orange streaks in the same pictures were false islands on the
shelf, already mended by L7-shore.

**A film from the ground waits for its stars, 28 Dec.** The stars are read after the ground, bright ones first, so the first
pictures of a film had few and the rest seemed to come out later. The ground view now says when its whole sky is in
(`data-true-sky`, as the system view does) and `ground-ages.mjs` waits for it before its first picture. Seen here: 142 to 152
lit sky pixels on both sides of the dwarf's change of colour, where the first picture had had 65 against 138.

**A sunk sea seen from its old shore, 29 Dec.** Two faults in the 4K test, both seen again here at step 3 and both gone:
- A pale square on the far water. The mirrored look was held at 0.02 or more above level, so every point of the last degree of
  water had one look at the sky, and a gap in the cloud there stood on it as a block. It is held at the view tables' lowest row
  of sky now (`SKY_LEVEL`).
- A dark line along the horizon. The eye stood 14 m over the sunk sea, so sky shows a little under the level line, and the dome
  shaded all of that as air over ground. Only what lies under the lowest line of sight (`uSkyLow`) is shaded so now.

**No jumps as a sea leaves its shore, 29 Dec.** The 4K film of Ixora's sea going (553 pictures) brightened twice in one
picture, by 1.15 and 1.7 times, and its sand changed at once. Found by replaying those dates and writing down what each of
the camera's 24 looks met:
- Each look was one point of the kernel's samples, 37 m apart: three turned from bright water to dull sand together. A look
  now stands for its part of the picture (16 points, `viewLooks`), and the water's edge is where the drawn ground rises
  through it (`seenAt`), as the sea's own sheet is drawn. 104 to 105: exposure 14% before, 1% now.
- The sky counted 0.15 of the land to the meter as soon as any deck was there, so the first steam (2% of the sky) opened the
  picture by two thirds. It now counts by how much of the sky the deck closes. 114 to 115: 66% before, 2% now. This also
  moves a half cloudy day's exposure on every world.
- A sample under a sea was drawn as sea floor, though the sea is a sheet over it: what showed was sand standing out of the
  water, smooth and rockless until its whole sample dried. The bed is now the open ground it is; its bumps and rocks come
  out over the last half metre (fudge register, GD2-shoal).
- The app gave up glare and pixels when frames were slow, in the middle of a film. Main's `TrueRun.filmed` cures that for a
  film that holds the picture's time; `ground-ages.mjs` does not hold it yet (its film was shot on a branch of its own).
- On the RTX 4070 at 4K the light held (1% at both), and one hop was left at 104 to 105: the sea's sheet ended with the
  cell its last wet sample touched, though the drawn ground, smoothed, still lay under the water there; and the bed took
  the open ground's brightness without its colour. The sheet now runs one cell further under ground that stands above it
  (never over dry ground below it, `wetOnly`, `seenAt`), and the bed takes the mean colour too (`openGround`).
- The sky went from orange to blue-green in one picture as the steam's cloud passed half cover (4,615.7808 million years):
  today's dust was dropped there all at once. It now goes with the clear sky the cloud leaves (`hazeUnder`).

**What the next package needs.** One kernel answer to "this world at this date" (Alex, 21:26: "yes to all", question 5): the
accounts' sea, air, gases and warmth, which today only `read_living_cover` gives, read by the card, the globe, the climate
and the ground alike.

**Not in it.** A kept look ahead does not yet change the world's own page: its sea and air there are still those it was
made with (GD2-kept-accounts, for the worlds step of the engine). A white dwarf's world does not freeze its last air,
because it has none by then; a farther world might, and does not.

**Goldens.** `time.json`, `time-generated.json`: the time settings gained a block, and seas start to boil at 1.107 of Earth's sunlight
for an Earth mass where it was 1.1, about 60 million years later for the Solar System. `areas/living.jsonl`: the new answers. The core golden has not moved.

**Checks.** `worlds_tests.rs` (the fall by hand, nothing lost to the unit, half steps land on the same dates, nothing else of
a run changes, a replay reaches the same head); `living_tests.rs`; `world-then.test.ts`, `ground-then.test.ts`;
`tests/ui/ground-ages.e2e.mjs`, its True part on the PC's list. Looked at in the cloud's software True: trees are not drawn
there, so the PC's look is owed. Pictures: project files `sse4/handover-screens/GD2-screens/`.
