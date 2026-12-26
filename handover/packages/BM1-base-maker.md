# BM1: the base maker

Alex, 25 Dec 2026, 22:43 to 22:56: "we just wnt a modular base builder as a procgen function that can use various somp;le
formes to build this base and a whole set - maybe even let the builder just generate them for x people"; "command station
and living quarters then labs moe quarters, power, comms etc... based on solid scince andplanetary conditions - vacuum
harder than terraforming... but also allow manual assemplby"; "roads and tracks between areas and vehicle garages";
"creative on how they look too"; "tie these into the traveller station codes... able to do orbital colonies too"; "it just
knows to need to place them at an interesting PoI on the planet".

## How it works

1. **The sums** are the kernel's: op `base_sums` (`sse-nav/src/base.rs`) runs the block family `sse.base`
   (`packs/base-physics/formulas/base.json`): the air inside matched to the air outside, the wall that holds the
   difference, soil over the rooms for the dose, heat lost, panels or a reactor (by the length of the night), how far
   off the reactor stands, and whether wind asks for bracing. Figures a head come from `base_design` in the base-ships pack.
2. **The rooms** (`base-maker.ts`): the purpose and the head count choose them, command first, then quarters. They grow
   on a grid from the command room, each to the free edge its likes score best. Where nobody can step outside, all is
   one joined thing with two airlocks or more. Where they can, buildings may stand alone with doors.
3. **What stands apart**: pads, panels or a reactor, a mast; `base-ways.ts` lays paths, tracks and roads round the rooms.
   The ground shader draws them (`ground-tracks.ts`), rutted where tracks.
4. **In orbit** (`base-orbit.ts`): the station sums size it. Weightless cans for a few, arms swung at the least radius
   people can stand for more, and past 480 cans a shape from the station builder.
5. **By hand** (`FloorPlan.svelte`, `base-plan.ts`): the same blocks on the same grid. A generated base can be changed,
   and a base already standing opens from "Blocks" on its card. The build is an ordinary Shipyard build with one more
   list, `ways`.
6. **Where** (`base-site.ts`): the world's own points of interest in the order the purpose likes, then dry level ground
   beside one, judged by the landing sums.
7. **The codes**: the general half knows nothing of a game. A pack brings `base_orders`; the Traveller pack has 14.
   "Its codes call for" lists what the world's codes ask for, and one press lays it out and puts it down. "Put all there" does every one
   the codes call for: ports and stations in orbit, each on its own part of the round, the rest by a place that suits them. An
   order may say `ground`, as the corsair base does: it is a hideout, whatever its template says (Alex, 26 Dec: "dont
   forget the traveller pack spawning these").

## Choices

- `modular-base` keeps its layout (the picture Alex sent) and is now made of the working rooms. The publisher's name for
  it does not ship.
- A look is picked for the spot; the strange ones only when asked for, and a look made for the purpose comes first (salvage for a hideout).
- Alien looks (Alex, 26 Dec: "we did not get very many more alien looking bases. Organic? crystaline? bubbly, grown") are data, not code:
  a style's `masses` say which profiles stand on a room and how thick. `room-masses.ts` draws all of them, and keeps them out of doorways.
- Power follows what is drawn (`loads`), and the GM may ask for solar, fission, fusion, or solar with either (Alex, 26 Dec:
  "we can always autogenerate power reqs (fusion or solar or both"). Asked for sun where there is none, it says so and burns.
- Nobody at all (a code can ask for an empty field) gives a pad and a light.
- Every pad has a target and the scorch of past landings, and its number where a place has more than one: the H first drawn there
  is the helicopter sign (Alex, 26 Dec 2026: "Why H on the pad?", then "number and taget marks - blasted char in the centre"). `number` on a placed marking says which.

## The Base yard

Alex, 26 Dec: "a separate tab maybe, a different name, but same area in UI", "user needs a sketchpad to put stuff together and
reuse", "they can handbuild like ships, the wizard that has people and purpose, same idea reused". So the Shipyard's screen has
two benches, Ships and Base yard (`ship-builder/src/BaseYard.svelte`). The yard uses the maker's own parts: `makeBase` is the
wizard, `FloorPlan` the plan, `withPower` sizes the power again after every change by hand and leaves what stands where it was.
A kept base is one design: its build is the base, and what stands by it is the design's `compound` (`base-set.ts`), so it goes
down whole from the yard or from "Built to a design". Kept bases and the packs' ground builds are not listed among the ships.

`settings_in_force` is the first screen's worth of SD5: a screen asks the kernel for settings by key
(`session.settings`) in place of fetching a pack's file. The other fetches still stand.

## Stores, uneven ground and lamps (26 Dec)

Seen in True on the PC's RTX 4070 (Mars and Earth, seven bases): walls 30 m tall on a 27 degree slope, lamps that dazzled from
every side, dark slabs under rooms without legs, the solar field in front of the base. What followed, with Alex's words:

- "avoid pointinbg them on very sloping ground": `levelNear` looks for the levellest ground within 800 m, and says so when it moves.
- "each building on its own levelling plkatform ... sloped corridirs between", "or chunks": `ground-levels.ts`. Rooms that touch are one
  chunk; a passage with a chunk at each end is a ramp. It is worked out when a base is stood on the ground as drawn, so kept and
  hand-made bases do it too, and nothing about it is stored. Rows of panels each stand on their own legs.
- "vary the storage for trype ... spread out across a base for redundancy": `sse.base.reserve` and `BaseSums.stores`: what is kept, for how
  long by where it can be had (outside, made, kept), in how many stores. Losing any one leaves the whole reserve.
- "large cylinders ... in teh style of teh architecfure", "from headcount and starship fuelling capability": `room-tank`, one upright tank
  that takes the base's room style; `putStores` puts a farm on each side and the fuel out by the pads.
- "ensure we have waste recycling as an area": `room-recycler`. A second plant, store or airlock goes on the far side from the first (`spread`).
- "they shoudk just flack when time is running at their rate": lamps burn steady while the clock is stopped. The erratic flashing was
  the pick of the eight lamps that light the ground: it was made by each lamp's light at that moment, so every beat swapped lamps in
  and out. A lamp now keeps its place by what it burns at when lit (`lit_lm`).

## Traps

- Ways are kept in metres from the first room's middle, so moving that room must move them back (`roomChanged`).
- `node-4` does not stretch, so colony strings are made of cans, which have ports of their own.
- A kept base has `design` on the pieces that draw power; a piece without one draws nothing.
- The sums are asked twice, the second time with the walls and loads drawn, because heat lost sets the power and the power sets the panels.

## Owed

A second True look with all of the above, on more kinds of world and in orbit. Alex asked on 26 Dec for: industry (refinery,
fuelling station, gas, liquid and solid mining, with processing plant by the big tanks), a base wrapped round a small asteroid,
cities ("megaconstruct sizes") and a clear dome over a crater. Ground dug out for a base should use the stored dig records (DG1).
