# FL1 to FL3: floating in any liquid, leaving from it, and waves with real height

Alex, 31 Dec 2026: "we need a general pupose system that can be applied to ANY ship", "waves, sea Dragon takeoff may be
fun! On water worlds likley used a lot more", and "we say "water" but we mean "liquid" - stay general".

## What was built

- **Eleven blocks of physics**, family `float` (`packs/base-physics/formulas/float.json`, written by
  `scripts/build-float-blocks.py`): what a slice under the surface holds up, what keeps a hull standing, how long it
  bobs and rocks, how it rides a wave, how hard a liquid meets it, its drag, and the pressure below. Each can be opened,
  read and changed.
- **One mechanism for any hull** (`crates/sse-nav/src/float.rs`): a hull is an outline from foot to tip and a mass. It
  is cut in slices and leaned every way. Out comes whether it floats, stands on the bottom or sinks, every way up it
  can rest and how deep, how it rides each wave, how hard a splashdown stops it, how it settles, and how much ballast
  would stand it on end. A ship, boat, dock, barge and base are all the same thing to it. No craft and no liquid is
  named in it.
- **Op `float_craft`**: the same at a place on a world, in the liquid that is there: its density from the data sheet at
  the climate's own temperature, the world's own gravity and depth.
- **`plan_descent` takes `splash`** (the hull that meets the liquid): verdicts `splashed-down`, `sinks` and
  `broken-by-the-splash`. Without it a site under a liquid is as bad as it was. A deck standing in a liquid (a barge) is
  now a caution and no longer a danger, so a landing on one can be a good one.
- **`plan_ascent` takes `afloat`** (FL2): the rocket stands in the liquid, on ballast where it needs it, lets go, and
  lights with its engines under the surface. The liquid's lift, drag and pressure on the nozzle are felt until it is out.
  A rocket too weak to leave `stays-afloat`. Heights count the engines' mouths, below zero while under.

- **Waves with real height** (FL3): in True the liquid's surface near the site rises and falls with the world's own wave
  trains, the ones that already set its light. It is the same sheet cut finer, so the shore is where it was
  (`swellSea`). `swellAt` gives the same height and slope at any spot, for whatever floats there to ride.

## Against real craft

Nothing was tuned to these.

| Craft | Ours | Known |
|---|---|---|
| A capsule about Apollo's size | rests two ways: upright, and nose down leaning about 115 degrees | Apollo's "stable one" and "stable two" |
| The same, 9.5 m/s down on water | 18 g flat, 6 g hanging at 27.5 degrees; 12 g flat on methane | hand sum of von Karman's law: 19 g flat |
| Sea Dragon | falls over with no ballast; lights with its engine 78 m down; out after 3.8 s at 40 m/s; about 1,250 t in orbit, stage and all | a study's figures, popular accounts say about 5 s; never flown |
| A boat | sits as deep as mass over density and the surface it covers | Archimedes |

The report behind Sea Dragon and the Apollo drop tests could not be fetched from here, so neither row is checked against
its first source yet.

## Traps

- On end, a hull's slices are all under or all out, so slices are cut thinner where the surface crosses them.
- Lean is 0 on its foot, 90 level with its deck up, 180 on its nose, -90 on its deck.
- `sd-stage-1` and `sd-stage-2` in `scripts/spaceflight/build_craft.py` share Sea Dragon's mass out wrongly (16,200 and
  2,100 t; about 11,600 and 5,900 t adds up and reaches orbit). To be put right with the page's part.
- `packages/renderer/src/floating.ts` still sums a boat's own depth; it moves to `float_craft` next.

## Next

The page: a rocket drawn standing in the liquid and leaving it, spray, splashdowns, barges, and boats and docks on this
one mechanism, riding the drawn waves, with a few ready examples. A ship's outline comes from its parts
(`crates/sse-nav/src/figures.rs`, "Land and launch any ship anywhere").

To look at on the PC in True: waves near the site, the join 1.2 km out, a shore with waves on it, and the frame rate.
