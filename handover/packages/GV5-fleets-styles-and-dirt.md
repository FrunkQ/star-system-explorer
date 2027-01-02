# GV5: a base's own vehicles, three looks of them, and dirt

Thread "Model Mars rovers and future vehicles", 31 Dec 2026. Alex: "The colony creator needs to sprinkle a correct set of vehicles in
reasonable places as a base grows. Maybe have to add a few more styles, some retrofuturistic, some looking like they came out of Soviet
Russia. And perhaps a few more different types of vehicle too, in a couple of styles."; "Will they get dirty?"; "if it's super intensive on
GPU or CPU and won't work on a phone or anything, don't worry too much."; "spread them in apprpriate packs."

## Done

- **Sixteen more vehicles** from one set of plans (`scripts/spaceflight/styled_vehicles.py`): open buggy, crew bus, truck, tanker, dump truck
  and crane, drawn plain, retrofuturistic or Soviet. All drive.

| | Plain | Retrofuturistic | Soviet |
|---|---|---|---|
| Open buggy | Hare | Swallow | Zayats |
| Crew bus | Camel | Swan | Verblyud (For All Mankind) |
| Truck | Ox | | Byk |
| Tanker | Otter | Pelican (space opera) | Vydra |
| Dump truck | Rhino | | Nosorog (For All Mankind) |
| Crane | Giraffe | Stork (space opera) | Zhuravl (For All Mankind) |

  Those with no pack named are in base parts, so every campaign has them.
- **A base has vehicles** (`packages/renderer/src/base-vehicles.ts`). What it is for and how many live there say how many of each job; its ground and
  the look of its walls say which. Tankers stand by the fuel, dump trucks by the pit, trucks by the garages, buses by the pad, cranes
  by the works. Never on a room, a pad, a road, a pit or its room to grow, before a door, or where the ground is wet or steeper than 0.2.
  Strange walls (coral and the like) have no truck to go with them, so those bases have none.
- **More come as it grows.** More people have every vehicle fewer had, and more, so keeping new rooms adds only the new ones; what stood there is
  never moved. They are as secret as the base, and one Undo takes back rooms, pit and vehicles.
- The base maker shows them in its picture and names them; a tick box leaves them out.
- **Dirt** (`vehicle-dirt.ts`, drawn in `ground-built.ts`): the colour of the ground under it, on wheels and lower body first, further up with
  every kilometre in its log. Mud where it rains and damp soil where things grow. Only vehicles pay for it: two uniforms and two noises.

## How to add to it

- The rules are data: `packs/base-ships` `base_design.fleet` (looks by wall style, jobs by purpose). Any pack offers vehicles in
  `provides.other.base_vehicles`: `{id (its design), jobs, look, needs?, suits?, size_m}`. `look: "any"` goes with every wall. The kernel takes no unknown
  key on a design, so the job is said there and not on the design.
- A base keeps what its vehicles were chosen by in its build (`BuildRecipe.fleet`), but not its purpose: a hideout must not say so to players.

## Known limits

- A base made before this has no `fleet` in its build, so growing it adds no vehicles.
- A vehicle taken out of play does not come back when its base grows.
- Dirt is brought up to date when a drive stops, not while it goes.
- Every vehicle bases park is checked for pieces that touch nothing (`craft-joined.test.ts`); a new one must pass it.

## Its browser test, 1 Jan 2027

`base-maker.e2e` failed now and then where the base grows. Nothing was missing: a plan's seed comes from the time of day, one in
about ninety has the Soviet tanker (Vydra) come next, and the test's own list of names lacked it. Made again with seed 181, to the
last figure of GitHub's failure. The names now come from the pack. Undo takes back the digging first and the vehicles just after;
the test waits for both.
