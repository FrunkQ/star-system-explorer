# BM2: industry, cities and the clear dome

Thread "Build a procedural base maker", 26 Dec 2026. Follows BM1 (`BM1-base-maker.md`).

Alex, 26 Dec: "do we have fuella=ing stations gas/liquid/solid mining outpoststs etc. Eg all teh indutcial use cases too", "and witha
load of processing facilities - related to those big tanks", "gas lots of high pressure tanks, liquid - lots of tall tanks. solid -
stirage and holes", "could we use this to build cities? Maybe even a clear dome as an option over a crater".

## Built

- Five purposes: gas field, refinery, mine, fuelling station, foundry. Each names its `works` (what stands there, one for so many
  people), its `wares` (what it wins and keeps) and its own power loads.
- `base_sums` takes `wares` and answers with how much of each waits for a ship and in how many stores, by the same block as the
  other stores (`sse.base.reserve`). Gas is kept in spheres, liquid in tall tanks, ore and metal in silos. For a ware that is
  dug it also gives `pit_m3` and `spoil_m3`: the rock taken out and the loose rock tipped.
- `works-pieces.ts` draws the parts: spheres, silos, columns, compressors, a flare, pipe racks, a wellhead, a crusher, a furnace,
  the two city buildings and the dome. All are parts of the Base yard's palette, so they can be placed by hand.
- Past 400 people (`TOWN`) the base is the middle of a town: blocks of nine buildings on a grid of streets, taller toward the
  middle. 200,000 people is the most the maker takes.
- Clear dome: a tick box. No soil goes on the rooms under it, and the pads, the fuel and the reactor stand outside. On the ground
  the maker looks near the spot for a real hollow the right size (`craterNear`), puts the base on its floor and the dome on its rim.
- Round an asteroid (`base-rock.ts`): in orbit, belts go right round a small rock with the cans and the tanks strapped to them, the plant
  bolted to the flat at one end, and a mast with power and radiators at the other. The rock is as big as all of that needs. It is a
  construct like any other, so it is drawn wherever one is, and `rockShare` is the one shape both the drawing and the layout read.
- The ship broker no longer offers a base's own parts for a ship.

## Traps

- The survey's crater list starts at about 70 km on the Moon, so a crater a dome can cover is found from the ground's heights.
- A dome is founded on its rim only (`hollow`): its foundation has an inside face, since people stand in it.
- `patchRound` now drops to a coarser level when a patch needs more tiles than one ask brings; before, the far side was left out.

## Owed

- The pit and the spoil tip dug in the ground with the dig records (DG1), and listed on the map as made by people.
- A look in True on the PC.
