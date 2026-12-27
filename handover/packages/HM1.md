# AD1 and HM1: living layers in the air, and the Hail Mary fan pack

Design: "Jungle drop and golden shot", sections 10.8 and 10.9 (project files), cards 1 and 2 only. Ruling: `handover/decisions/0020-rulings-during-the-build/2026-12-25-hail-mary-fan-pack.md`.

## AD1, general

- `weather_blooms`: a pack hangs a coloured, patchy layer in the air of any world that holds its gas. Fields: `gas`, `optical_depth` at `at_share`, `at_bar`, `width_ln_p`, `cover`, `colour`, `particle_radius_um`. Every pack's rows count. No base pack has any.
- The Chart drew haze as if it took no light, so a dark layer brightened a world. It now takes the light its colour says, by the same rule True uses (`addAbsorbing`, `packages/renderer/src/weather.ts`).
- Organic haze now needs methane at a tenth of the carbon dioxide or more (Trainer et al. 2006; Haqq-Misra et al. 2008), so a world of carbon dioxide with a little methane is not a Titan.
- A pack's `systems` (base-sol's sheet shape) are offered under Make a system, "From your packs" (`packSystems`). They enter as authored.
- True thins the gas drawn in front of a layer that hangs at a height (`gasInFront`, `packages/renderer/src/true-air.ts`), so eight bars of blue air no longer cover a layer at a fiftieth of a bar.
- A pack's ships are listed in the Shipyard after the stock ships (`packShipDesigns`) and open there.
- Postcards: a world's card keeps the date of the weather that was on (`ViewChoice.weather`) and its front is drawn with it, on the live globe and on the card alike (`packages/views/body/src/day-weather.ts`). A ship's card was drawn 360 px tall and stretched to a square, and had no background; both are put right (`photograph-build.ts`).
- The globe put its old sharp picture back at rest on a slow GPU after its weather changed (`restStep`, `packages/renderer/src/stage/stage.ts`).

## HM1, the pack

`store-packs/hail-mary`, written by `scripts/build-hail-mary-pack.py`: Tau Ceti with Adrian, 40 Eridani with Erid, Taumoeba and Astrophage, the Hail Mary and the Blip-A. See its README for where it parts from the book.

- Fuel for the book's times comes from the relativistic rocket: 41,487 t and 798,328 t.
- The book's figures came from published summaries, not the book. Astrophage's grain mass is from memory. Both are marked authored in the pack.
- Not here, by plan: the meeting, the dip and the dated flights.

## Second pass, 25 Dec 2026: the film's ships, and the Liberator

Alex asked for the Hail Mary and the Blip-A as the film has them, the centre of the Hail Mary sliding out on its cables, the two ships turning together when docked with the tether out, and the Liberator in a Blake's 7 pack. All are built from Shipyard parts. What the Shipyard lacked was added as settings and general parts, never as a drawing for one ship.

**Settings any part now has.** Narrow either end (`scale.taper`; mass, room and skin follow it). Move the stern or nose end toward the ship (`lean_m`, `lean_nose_m`) and stand it off the hull (`out_m`), each following the hull it is clipped to. Slide along the hull (`along`). Carry a strut's tip forward or aft (`tip_m`). Clip on up to six copies. One point is offered on each part's hull instead of a grid of them, and the part is slid from there.

**Parts.** Hull sections (plain, fluted, eight-sided, six-sided), a round tank, a swing joint, a strut plate, a petal shroud, a six-spar frame, a rack of rods and a lattice plate. The shell's area figure (27.4 kg/m2) is from the Apollo 13 press kit's interstage and has not been checked against a second source.

**The ships.** Hail Mary: 47 m, four states (together, slid out on its cables, swung across them, turning). Blip-A: rods about 300 m long, the film's look; the book says 139 m. Docked pair: a design of its own, turning at 2.95 rpm. Liberator: `store-packs/blakes-7`, 780 m, read off a side view Alex supplied; weight, fuel and thrust are ours.

**The tether is the general one.** The Hail Mary's cables are the let-out mount (`Mount` state `let-out`) that any design can use. The line let out into air (LN1) builds on this same mount, with reel speed, hang, drag and pull added to it, and the sampler as a part on its end. There is to be no second tether.

**Faults found and put right.**

- A ship told to change state drew one frame and stopped on a slow GPU: the stage asked whether anything was moving only before it drew (`tick`, `stage.ts`).
- A postcard taken after a state made the ship longer or set it turning stood as near as the state before, and cut the ship off. The builder now reports its camera again when the framed size changes. Seen by eye on the cards; no automatic test covers it.

**Known.** In the docked turn the line is drawn straight along the Hail Mary, though the pair's centre of mass sits to one side, so a real one would hang about ten degrees over. Since AT2 the two ships can be joined, let out and turned as two craft, and then they do hang that way; the docked design stays as it was.
