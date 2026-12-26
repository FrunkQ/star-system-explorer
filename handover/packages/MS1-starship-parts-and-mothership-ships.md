# MS1: starship parts, and the Mothership ships fan pack

Ruling: `handover/decisions/0020-rulings-during-the-build/2026-12-25-mothership-ships-fan-pack.md`. Thread: "Build the Mothership ships pack". No core golden moves.

- `store-packs/starship-parts` (`sse.starship-parts`): general parts, nothing from any book. See its README.
- `store-packs/mothership-ships` (`fan.mothership-ships`): sixteen designs, all recipes of palette parts. The Metamorphosis is `fan.mothership-ships.metamorphosis`; the Another Bug Hunt pack refers to it by that id.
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

Jump reach and jumping a built ship on the voyage planner (YD16); the book's ground vehicle; a scene of any ship. Flat-sided `shape.solids` would let the other small craft lose their lathe look, as the Dunlin has.

## The Dunlin (26 Dec 2026)

Alex, in the thread: "use our drop ship - far better!", "ours is maybe too big - that is 17m", "we can maybe tweak the engine physics to something more efficient ?". The Kittiwake is 37 m and 111 t, so the pack carries a 17 m one written from its recipe, with a gas-core engine. Mérida Arcane-1 is gone from the fan pack; the raider, corvette, troopship and explorer carry the Dunlin.

- 19.8 t full: 9.7 t of ship, 8.1 t of hydrogen, 2 t of people and kit. Down from low orbit round an Earth: 150 kg of hydrogen, 49 W/cm2 at worst against tiles good for 66. Up again with a tonne of people: needs 9.9 km/s, has 10.1.
- The engine's exhaust is the 1968 study's; its weight is our guess (twenty times its weight in push; the study's manages 1.3). With the Kittiwake's own engine a 17 m ship has about 5 km/s and stays down.
- Found on the way: the Shipyard stood a flat-sided part on edge when it was clipped to a hull (the Kittiwake's tiles). Fixed in `partShapes`, with a test on both ships.

## Armour, char and tiles (26 Dec 2026)

Alex, 01:13 UTC: "need to give these the industrail armoured panel look and char makrks and heat shield".

- A design's `look` (the jungle drop's livery) is now worn in the Shipyard too: `dressed` in `assembly.ts` puts it in the build's own `looks.livery`, and `builder-scene.ts` paints it with the ground view's own nodes (`livery.ts`). Parts painted a colour get the plate, shields get the tiles; a part painted with a library finish keeps it.
- Char: `livery-marks.ts` says how near each point of the hull is to an engine's mouth; the shader breaks the edge up. Shipyard only so far: the ground view gives no `scorch`, so a landed ship shows soot from the air but not from its engines.
- Every ship names bands and most a number (ours, not the book's). Ships over 90 m use `heavy-plate`, the library's armour in plates two and a half times as big, carried in their own build.
- Heat shields: the escape pod and the coffin lander had none; both now have one, the engine through its middle, as the drop pod and the Dunlin do. The other small craft stay in space.
- Looked at in the real Shipyard, all sixteen and the Dunlin: no errors. Not seen on the PC's graphics card.

## Names under the wear (26 Dec 2026)

Alex, 01:55 UTC: "names need tweaked not wrapping the sphere on the metamorphosis - and it looks too clean now on wethered ships - should be under the soot".

- The name was a clean sheet bent to a cylinder and stood 3% off the hull. It is now paint in the carrying part's own material (`name-paint.ts`), for every ship in the Shipyard: laid round a ball or a drum, straight on a flat side, on both sides of the ship, under the plates' seams, chips, grime, soot and char.
- A deck inside a hull gives its name to the hull (the Gauss-FAC Grendel's was hidden). On decks the name hangs below the windows.
- The Grail VI, Metamorphosis and Paragon had a ring part round the ball, which would cover the name: it is now a painted stripe behind it.
- Left: the Contessa's two rings of escape pods still cover some of its name.

## Running lights (26 Dec 2026)

Alex, in the project chat: "do ships have flashing lights? and  running lights?" (02:12 UTC), "maybe just a slider to simple running lights to many more. save hand placement" (02:13), "defaukt to running lights - long ships would have several sets" (02:14).

- `running-lights.ts` finds the places from the ship's own shape: red to port, green to starboard, flashing red above and below, a white flash at the nose, a white light astern. One set for every 45 m or so, six at most. Nobody places a lamp and no pack needed changing.
- On by default for any craft with engines. The Shipyard's Fit out tab has one slider, "Running lights", kept on the design (`running_lights`, 0 to 1): none, simple, more, many. Past simple come red tips on the panels and rows of white markers along the hull.
- Real craft of the past (a pack's designs flown by 2025, rockets, assemblies) keep only what they had: none unless asked for. Our choice.
- They flash in the Shipyard and on a ship landing or landed after dark, and stand steady under reduced motion. On the ground they light what is round them.
- Looked at: five ships in the Shipyard, its picture taken at each beat; the Kittiwake landed at night, from four sides, with the ship turned for the look. Not seen on the PC's graphics card.
- Left: the lamps do not light the hull in the Shipyard; ships in flight in the True view carry no lights yet; lights that go out when the power does.
