# FL4: afloat on screen

Alex, 31 Dec 2026: "waves, sea Dragon takeoff may be fun!", "we need a general pupose system that can be applied to ANY
ship", "general reuasble systems - even better if a few can be used in examples".

## What was built

- **Any rocket can leave from a liquid.** Over open liquid the launch panel's Pad list has one more choice, Afloat
  (`LAUNCH_LOOKS` in `packages/renderer/src/launch-pad.ts`). Nothing is built. The rocket stands as deep as `plan_ascent`
  says, lights under the surface and comes out in white spray with no smoke. `AFLOAT_FILM` is its film.
- **Any craft over open liquid comes down on its own hull.** `plan_descent` takes the outline LA1 reads off its parts
  (`Hull::of_parts`), and the way it comes down: on its shield, belly or foot, hung at its parachute's `hangs_deg`. No
  page has to send `splash`. Over a liquid it is not asked for legs. If it breaks or sinks, `can_land` says no and why.
- **What is afloat rides the drawn waves.** `packages/renderer/src/float-ride.ts` sums the kernel's `rides` over the same
  trains the water is drawn with. `packages/views/surface/src/riding.ts` asks once for each set of waves. A waiting
  rocket and a landed craft use the same two files, and boats will.
- **After a splashdown** the craft goes under, comes up and falls over as `splash.settling` says, then lies at rest.
- **A part's weight sits at the middle of its shape** (`heart` in `figures.rs`): a cone's is low in it, not half way up.
- **Examples** in Spaceflight history parts 0.1.12, page "Down and up at sea": Sea Dragon, Apollo's command module,
  Starship V3. Sea Dragon's stages now weigh 11,600 and 5,900 t (they were 16,200 and 2,100), with 550 t aboard.

## Checked

`any_ship_tests.rs` `craft_come_down_on_the_sea_on_their_own_hulls`, `afloat_tests.rs`, `float-ride.test.ts`,
`tests/ui/afloat.e2e.mjs`.

The floating area's stored answers moved by one line of words: a launch from the sea is "well clear", where it said "clear of
the tower". No core stored answer moved.

## Traps

- The drawn ground's height at a sea can be its floor (`heightFar`): a film's camera set on it stood 4.9 km down. Afloat,
  the camera's ground is never lower than the surface.
- `ascentAt` held every climb at or over height 0, so a rocket lit under a liquid was drawn jumping to the surface. It now
  climbs from where the plan starts it.
- `launchScene`'s first thing is the pad only where there is one. Find it by its id.

## Known gaps

- A belly lander's model (`landerShip.belly`) keeps level: only its height is the liquid's.
- The climb starts from still liquid (fudge FL4-leaves-waves).
- For All Mankind's own Sea Dragon has no engine on its second stage, so it burns only the first. Putting that right
  changes a published world: ask Alex.
- The barge landing and boats on other worlds' liquids wait for the colonies' boats (PR 1560): FL5.
- Sea Dragon's figures come from summaries of the study. NTRS could not be reached from here.
