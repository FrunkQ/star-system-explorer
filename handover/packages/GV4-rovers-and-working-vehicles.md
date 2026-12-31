# GV4: the Mars rovers, six working vehicles, and newer packs in old campaigns

Thread "Model Mars rovers and future vehicles", 31 Dec 2026. Alex: "do we have the mars rovers modelled?"; "yeah and add some other
coolm vehicles for other sited. futuristic processors, transports for the environment, etc."; "add to repective packs"; "and add the
mothership ground vehicle to its pack"; "i did add it. not sure it drives does it. that system did not exist then".

## Done

- **Mars rovers** (`scripts/spaceflight/rovers_mars.py`, in spaceflight-parts): Sojourner, Spirit and Opportunity (one design), Perseverance,
  Zhurong and the Ingenuity helicopter. Their flights in the history pack draw these. The four rovers drive; Ingenuity stands, because small
  flyers are GV3. Curiosity is the postcard thread's (PC packages) and stands on its own shape, without wheels that drive.
- **Six working vehicles of our own** (`scripts/spaceflight/working_vehicles.py`), each for a kind of ground or air:

| Vehicle | For | Pack |
|---|---|---|
| Badger oxygen digger | dust and no air | base parts |
| Marmot long-range rover | weeks away from base | base parts |
| Walrus ice crawler | ice at 100 K | base parts |
| Tortoise heavy hauler | two or three times Earth's pull | base parts |
| Mole ice driller | buried ice on Mars | starship-to-mars-craft |
| Capybara river truck | jungle and rivers | another-bug-hunt |

- **Comoco Sawtooth**: it was in its pack and it drives. Its hull was plain blocks; it now has plates, glass, hatches, rails and guards. The
  pack's introduction says how to put it down and drive it, and the Shipyard's Example ships list vehicles under Ground vehicles.
- **A newer version of a pack takes the older one's place** (store packs design 8.1). Before, the app refused with "already in the stack", so a
  campaign that held an early Mothership pack could never get the Sawtooth. The Campaign box and the Packs page both offer "Replace 0.1.0
  with 0.1.1", after the same check of what would change. An older version can be put back the same way.
- **A rover geared to crawl gets under way.** The push from rest was that at 0.3 m/s, less than the drag on a rover whose best speed is 4 cm/s, so the
  real rovers never moved (`drive.ts`, a case in `drive.test.ts`).

## Traps

- Nothing may reach lower than the wheels, or a vehicle stands on its tail. A part with a form but no `solids` counts as a block its full
  radius deep, so `vehicle_kit.solids` always gives at least a bar.
- A form's stations must run forwards: a thin dish is an open hull, not one folded back on itself.
- `working-vehicles.test.ts` checks every vehicle in the packs; add a new one to its table.

## Seen

`node scripts/trailer/vehicles.mjs --screens <dir>` puts each down on its own world and drives it. Pictures: project files
`sse4/handover-screens/GV4-screens/`. Not seen on a real graphics card.

## Not here

What the processors make, and floating: they only drive. More kinds and styles, dirt, and colonies that park them: GV5 (Alex, 31 Dec 02:15).
