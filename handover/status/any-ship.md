# Any ship, anywhere (LA)

Owner thread: "Land and launch any ship anywhere" (opened 31 Dec 2026).

Alex, 31 Dec 2026: "we need a general pupose system that can be applied to ANY ship ... generally worked out from ship
config - eg: most ships CAN'T land :)". And: "we want general reuasble systems - even better if a few can be used in
examples". Say "liquid", not "water".

| Package | State | Log |
|---|---|---|
| LA1 whether and how any craft can land, from its own parts; every craft offered on Land | built | `packages/LA1-can-it-land.md` |
| LA2 the turn from belly to tail, worked out from its weight, its engines and how far they swivel; they light first | built, in PR 1570 with LA1 | [log](../packages/LA2-turning.md) |
| LA3 a runway landing flown: glide, flare, touchdown and roll, for any craft with wings and wheels | built, in PR 1570 | [log](../packages/LA3-runway.md) |
| LA4 capsules on their own shields and parachutes, small ones first, the rest of the craft left behind | built, in PR 1570 | [log](../packages/LA4-capsules.md) |
| LA5 balloons: how high any gas bag holds its craft in any air, and a launch from there | built but for the Take off screen, which waits for PR 1582 | [log](../packages/LA5-balloons.md) |
| LA6 parachutes on any craft, a shield and shell dropped on the way, airbags and a sky crane; Pathfinder and Curiosity as they came in | built, in PR 1570 | [log](../packages/LA6-onto-mars.md) |
| LA7 blades that hold a craft up, and rockets in the last metre; Dragonfly, Soyuz, Shenzhou | built, in PR 1570 | [log](../packages/LA7-blades-and-last-rockets.md) |
| LA8 a late, hard last burn for any craft that lands on rockets, its engines pushed past full for a moment | built, in PR 1570 | [log](../packages/LA8-last-blast.md) |
| LA9 the way down through air that turns with its world, climbs out of deep air, and engines that ease off in thick air | built, in PR 1570 | [log](../packages/LA9-turning-air-and-deep-starts.md) |
| LA10 one sum for a visit, down with its cargo and back up; runways with a length; engines lit in time in thick air | built | [log](../packages/LA10-there-and-back.md) |
| LA11 how a landing film ends (still up, or lost), and the light over an airless world from high up | built | [log](../packages/LA11-how-a-landing-ends.md) |

The Saturn V leaves the Moon and Mercury too: the LA7 log, at its end.

Floating, splashdowns and launches from a liquid belong to the thread "Float and launch craft on water". It reads
`crates/sse-nav/src/figures.rs` (outline, closed volume, middle of mass full and empty) and owns the liquid branch of the
kernel's `descent.rs`.
