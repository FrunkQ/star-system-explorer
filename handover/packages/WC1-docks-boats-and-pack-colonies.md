# WC1: docks, boats, and vehicles for every pack's colonies

Thread "Give pack colonies the new vehicles", 31 Dec 2026. Alex: "we got a whole load of new vehicles too? get the coordinator to redraw all
pack based colonies - so vehicles spawn"; "and watercraft I guess and docks... we need to extend colonies to recognise water." Flyers are the
vehicles thread's.

## Done

- **A base knows the liquid by it** (`packages/renderer/src/base-shore.ts`): seas and lakes from the kernel's own ground, flowing rivers from
  its courses, of whatever the world has, with where the top stands, how deep it is and what it weighs. A dock runs out from the nearest
  good shore to where its boats float, a track is laid to it, and boats lie along it and at anchor off its head. None where there is
  nothing to float on, it is out of reach, too shallow, or too light a liquid to hold the boat up.
- **What floats, floats** (`floating.ts`): mass over the liquid's density and the surface the hull covers. The same boat sits a little over
  twice as deep on methane as on water. Aground where it is shallower than that; on the bed where the liquid has gone.
- **Seven boats and three dock parts** in base parts (`scripts/spaceflight/boats.py`): launches Coot, Tern (retro), Utka (Soviet);
  workboats Beaver, Bobr (Soviet); ferries Hippo, Cygnet (retro). Three new jobs in `base_design.fleet`. Their power and top
  speed are part figures already, for when they are driven.
- **A base meant for the water goes to it**: where a purpose chose a sea, a lake or a river, the base stands 150 m back from its shore. On land so flat that the liquid lies in pools behind the shore it goes back farther, until its own ground is dry both as drawn and as a landing reads it: beside Titan's Lake Quenybe the bed falls about a metre in 1.6 km, so a decimetre of relief moves the shore by hundreds of metres. No dock of up to 72 m reaches a boat's depth there, so none is built.
- **One way round a base** (`base-round.ts`), used by the base maker, the Base yard, "Put something here", a pack's set of things and a
  postcard of one. So the colonies of Another Bug Hunt, For All Mankind parts, base parts and Traveller have vehicles, and docks where
  there is a shore, whenever they are put down, with no change to those packs' layouts.
- **A base that carries no fleet of its own** (drawn by hand, a pack's, or made before GV5) has one worked out from its crew or beds, its
  walls and its spot (`fleetOfBuild`). Growing one now brings its vehicles; those that stand by it already are counted first. A build may
  say `drives: {purpose, look}` where its rooms do not (Zvezda's are Soviet).
- **The dated packs**: `scripts/base-round.mjs` parks each base's vehicles by the same rules, clear of the base as it will be at its largest and
  of every ship that lands there, and the two timelines write each its own log. Before 1990 Jamestown drives the real lunar rover.

## Fewer, each where its work is (Alex, 31 Dec, 16:57 to 17:03)

His words: "too many vehicles on Samsa - just have one or two for a small base"; "suited to the terrain. Use the mothership one there"; "whst is it
used for, where should it be ... they wont bring more than they need"; "have one half in a garage"; "vehicles can move... buildings not so much".

- **How many**: one, and one more for every 40 people, on land; the same for every 80 afloat (`base_design.fleet.after_first`). So 1 or 2 up to
  59 people, 6 for 200. First comes something to get about in, then one for what is there to be worked (a pit, a fuel store), then each
  job as more people call for it (`chooseFleet`). A build kept before this keeps the rule it was made by.
- **Where**: a job has a list of places (`at`), likeliest first, and no two vehicles take one place while another is free. The first is backed right into a
  garage, which is shut (Alex, 19:10: "have the garage closed. it is thhere still... they can  get it from opening the door"; 19:12: "on this one anyway. gms can choose"); long trips start from out on the ground; loads by the works, the pad or the fuel.
- **Which**: on a wet world with the Mothership ships in the campaign, the Comoco Sawtooth comes first (mothership-ships 0.1.4).
- **A garage opens** (`room-pieces.ts` `gateOf`): it stands on the ground and not on legs, shut until `gate_up` on the room opens it, and then has room in it with the
  vehicle there. The floor plan has the button. The general door for any part is `door` (DK1); this gate is to be pointed at it.
- **A dock has its stores at its foot**: a store and a tank, or the one there is room for, with hard ground from there to the dock.
- The dated packs' bases were laid out again by the same rules: Happy Valley 13 vehicles for its hundreds, most others one or two.

## Not done

- Greta Base's picture up close in the garage is the small software picture, not the ground view.
- The Sawtooth's two whip aerials stand a little higher than a garage's roof and show through it.
- Boats are not driven. Nobody walks on a dock. Waves and tides do not move them.
- The dam's lake at Heron Station is made with the station, so no dock is put on it in the same press.

- Reference answers: `tests/golden/areas/ground.jsonl`, one line: Titan's ground now names its liquid, methane. Its seas are landforms, so its climate has no sea to take the name from. A landing or a base in one is told so. Since TS1 each stands at its own level, and a landing or a base reads that level (`Atlas::basin_liquid`).
