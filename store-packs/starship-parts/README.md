# Starship parts

General parts for working ships of the fusion age, for anybody's setting. Not tied to any book or game. Written for the Mothership ships fan pack, which names it in its `requires`; it stays a pack of its own so other sets can build from it (Alex, 15 Dec 2026: packs stay separate and composable).

- `pack.json` is written by `python3 -I scripts/build-starship-parts.py` (`--check` fails when stale, and runs in `scripts/check.sh`). Never edit it by hand.
- **Drives**: the fusion drive takes its exhaust speed, power for its mass, waste heat and radiator temperature from base-tech's `fusion-torch`, so it follows that sheet. 100 t of drive pushes with about 5 kN: long ships manage milligees, for weeks. Two methane and oxygen engines for small craft.
- **Heat and power**: tapered radiator vanes and sails, shielded and bare power plants, a flask of fusion fuel.
- **Rooms**: command modules, crew decks (round, six, eight and four sides, a sphere), ring hub, spokes and ring sections, sleeper bay, medical bay, laboratory, machine shop, life support, airlock, tunnels.
- **Cargo and craft**: containers, holds, hangars, armoured hull, and carried craft (dropship, fighter, skiff, work pod, escape pod, drop pod, one-way lander) that ride as cargo, so their engines do not count in the ship's.
- **The Dunlin light drop ship** (`sse.starship-parts.dunlin`): base-parts' Kittiwake at 17 m, written from its recipe and outlines, so a change there comes through on the next build. Armoured, with a docking port above and below its cabin, engines that turn in their arms, legs on the engine casings and a stern that drops as a ramp. The hull holds a tenth of the hydrogen, so its engines are gas-core nuclear rockets: exhaust 18.3 km/s from the 1968 nuclear light bulb study. **One guess**: each engine weighs 0.45 t and pushes twenty times its weight, where the study's pushes 1.3 times. It lands from orbit on a world like Earth and, with its kit left behind, takes ten people back up; the test flies both.
- **The Avocet light drop ship** (`sse.starship-parts.avocet`): the Dunlin's elegant sister, 19 m. The same engines in polished pods, a pearl hull over black tiles, a long glass canopy and arched wings. Each engine stands on the hoop round its own nozzle. Its wings slow it higher up, so it runs cooler than the Dunlin on the way in; it lands from orbit and climbs back, and the test flies it.
- **Hauling**: ice block, cargo net, net hoop, spreader frame, three-fingered claw. For a line between two parts, use a state with the let-out mount, not a part.
- **For star drives fed on antimatter**: a flask that holds 15.4 kg and wants 5 MW all the time, a square stellarator engine (fiction, and it says so), and a ribbed heat slab that folds along the ship.
- **Finishing**: drive petals, slabs and cage; twin gun house for the top and the underside; torpedo cell; canopy; garden drum.
- **Weapons and eyes**: autocannon, two lasers, two missile launchers, particle beam, railgun, jammer, targeting and deep-space sensors. Every reach comes from the weapon sums.
- **Fiction, and it says so**: jump drives rated 1 to 4 with the core each jump uses up, and a gravity deck. Each answers where its light, heat, momentum and energy go.
- Weights and sizes are ours unless a figure names a source. A room's weight comes from its kind's row in base-parts.
- Check: `cargo test -p sse-kernel --test starship_packs`, `node --test packages/renderer/test/starship-packs.test.ts` and `node scripts/pack.mjs check store-packs/starship-parts`.
