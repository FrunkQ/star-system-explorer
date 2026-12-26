# MS1: starship parts, and the Mothership ships fan pack

Ruling: `handover/decisions/0020-rulings-during-the-build/2026-12-25-mothership-ships-fan-pack.md`. Thread: "Build the Mothership ships pack". No core golden moves.

- `store-packs/starship-parts` (`sse.starship-parts`): general parts, nothing from any book. See its README.
- `store-packs/mothership-ships` (`fan.mothership-ships`): seventeen designs, all recipes of palette parts. The Metamorphosis is `fan.mothership-ships.metamorphosis`; the Another Bug Hunt pack refers to it by that id.
- **One general change to the Shipyard**: a radiator or solar panel now honours the `taper` and `sweep_m` its shape gives, as strut plates already did. Before, both were ignored and it drew square.

## How the figures were reached

- The fusion drive reads base-tech's `fusion-torch` when the pack is written. Push for 100 t is `2P/v` with P = 8,620 W/kg; `fuel_j_per_kg` is stated for what is thrown (hydrogen warmed by a little burnt deuterium and helium-3), so the energy balance closes.
- The burnt fuel is about a five-thousandth of the hydrogen thrown, so one 200 kg flask serves any of these ships; the biggest carries two.
- The test holds every ship's radiators to the drive's own rule (a tenth of the jet at 1,500 K, both faces).
- Lengths are checked against the book to 2 per cent.

## Traps

- Shells go in the main line with the tank or room in their `bay`, not the other way round, or the builder says the shell is too big for its bay.
- Carried craft are one part each, because their engines would otherwise blend into the ship's exhaust.
- A bay store may hold a mix id (`deuterium-helium-3`) and satisfies every reactant line of that mix.

## Not done

Jump reach and jumping a built ship on the voyage planner (YD16); the book's ground vehicle; a scene of any ship. Flat-sided `shape.solids` (the jungle drop's work) would let the small craft lose their lathe look.
