# DS3: the Avocet, an elegant light drop ship

Alex, 2 Jan 2027, on seeing the Dunlin as Ram: "Build another elegant dropship - slightly "show off"". It is a second ship in
starship parts (`sse.starship-parts.avocet`), beside the Dunlin and not in its place. Our own shape and name.

## What it is

- `scripts/show_ship.py` draws it: a smooth pearl hull over black tiles, one long glass canopy, arched wings, gold pins,
  bands and a gold nose cap. `avocet()` in `scripts/build-starship-parts.py` puts it together.
- It uses the Dunlin's engines, magazine, lamps and docking ports, and the same states, with one more: **Kneeling to board**,
  where its four legs draw in and its belly port comes down.
- Each engine stands on a hoop that lies round its own nozzle in flight and slides down past it. The flame goes out through it.
- The forward engines sit closer in than the after ones, so in space they all push straight astern and the forward flames pass
  under the arches of the wings. Nothing has to lean.

## Flight

10.8 t empty with 8.9 t of hydrogen, 21.7 t with its crew and 2 t carried. Twice the Dunlin's area meets the air, so it slows
higher up: 35 W/cm2 at the worst against the Dunlin's 51, and 1.7 g against 2.1. It lands at 2.4 m/s and climbs back with
10.17 km/s where 10.12 is needed. That is close: about sixty kilos more and it stays. The engines' middle is 9.06 m from its
stern and its weight 9.2 to 11.5 m, so its forward pair does more of the lifting when its tanks are low; they have the push
for it.

## The ramp, on the ground

A craft that stands offers what it does next: the first state its `landed` leads to that leaves the engines as they are and is
not the way it flies (`bellyShip().next`). The Land screen has a button with that state's name, "Ramp down" for the three drop
ships. Legs, ramp and the lean of the hull all move over the time the state gives, on rough ground too, and players see it
(`next` on the landing they are shown). `next-thing.svelte.ts` holds it. Taking off or landing again puts it back.

## Traps

- A part's `trim` tone is drawn as dark metal in space whatever `frames` says: gold is its own painted part.
- Dark glass on a built part needs `unlit: true`, or it is lit from inside as a window.
- A tank needs its wall figures (pressure, metal) or it weighs nothing and no gap is reported.

## Checks

`tests/ui/ramp-down.e2e.mjs` lands the Kittiwake, presses the button and presses it again. `starship_packs.rs` flies both ships. `starship-packs.test.ts` holds it to the same rules as the other drop ships: engines held
in every state, balanced push, feet, ports. `berth.test.ts` joins it to the Metamorphosis, door to door.
