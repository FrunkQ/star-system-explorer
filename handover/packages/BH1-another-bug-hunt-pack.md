# BH1: the Another Bug Hunt fan pack

`store-packs/another-bug-hunt`, written by `scripts/build-another-bug-hunt-pack.py`. Ruling: `handover/decisions/0020-rulings-during-the-build/2026-12-25-another-bug-hunt-fan-pack.md`. What is the adventure's, ours, a stand-in or left out: the pack's README.

## General, for any pack

- **A pack's own `groups`** are offered under "Put something here" beside the parts pack's (`packGroups`, `AddConstruct.svelte`), with the pack they came from named. Before, only the parts pack's were read.
- **A thing in a group may have a height** (`height_km`): it goes into orbit that far above the world, in the same press and the same Undo.

- **A group may say what it wants round it** (`setting`: river, hills, storm). The Surface screen then offers "Find a place for ..." (`findSetting`, `packages/renderer/src/find-ground.ts`). Closed woods on the whole-world tiles, kept where the drainage says a river gathers; storms from the kernel's own list, looked for 240 days ahead; the kernel's rain at the place with the storm at its nearest; then the roughest hills. A mid-latitude cyclone 3,600 km across brings 1 to 7 mm of rain a day at the ground there and a tropical one 60, so "a storm comes" was not enough: rain is read, never guessed.
- **A thing may say where it stands** (`near`: river, far bank, hills) and be a wreck (`wrecked`). `settleSet` (`settle-set.ts`) moves it to the bank, across the water or to the hillside as the set is put down, and the words say so.

- **A press that did nothing**: "Find a place" could be pressed once the tiles were in but before the world's facts were, and the press was dropped without a word. The browser test hung on it and main went red (26 Dec). The button now waits for both.
- **How long it looks**: the first version scanned all 64 likely places and took 55 s. It now stops at the first four places that have everything, likeliest first, and its scans list rivers only: 23 s here, for the same place. What is left is mostly the storms ahead (6 s) and the hills (7 s).

## Samsa

- Orbits: the first try had giants on ovals of 0.04 and the kernel said "watch". At 0.005 for the giants and 0.01 for the rest it says "lasts" in the four universes tried.
- Samsa VI: 1.39 au from an F8 star, 1.35 bar, 0.2 oxygen, 0.003 carbon dioxide, two thirds of Earth's water. With twice the carbon dioxide and a full ocean it was too hot at the equator, had too little land and wanted a filter mask. As it is, closed jungle grew somewhere on every one of the four universes tried. The pigment and the jungle are named in its record, as Ixora's are.

## Postcards

- Version 0.2.0 has eight, kept in `store-packs/another-bug-hunt/postcards.json`: Samsa VI, the radio tower and dam, Heron Station, Greta Base, the landing zone with the drop ship on it, The Metamorphosis, the drop ship, and the ship in the hills, which is hidden from the store and from players (`gm_only`).
- The ground pictures were taken by software drawing with the plants forced on (the basic tier draws none), at the place "Find a place" chose in the sample universe, 10.81 N, 122.26 W, at midday with a tropical cyclone's rain falling. Version 0.1.0's ground is gone: the river valleys (RV1) moved it.
- A ground card keeps the place and the time of day, not where the picture was taken from: "Go there" lands at the site.

- **The last one** (Alex, 31 Dec 2026, of the picture of Greta Base from its plan: "have this aslast pic on abh to show the base"): the same view with the garage shut, as he asked at 19:10. It is drawn from the design by `smallPicture` at -100, 12 degrees; pressed, it goes to Greta Base's place like the other ground cards. Published in 0.2.6.
- **0.2.1**: the drop ship is the 17 m Dunlin (Alex, 27 Dec 2026), so the landing zone and drop ship cards were taken again with it. The landing zone is dry, before the storm: lander `design:sse.starship-parts.dunlin`, no "before the storm" press. The parts pack on the store already has the Dunlin.
- **0.2.2**: the text says that what is put down starts known to the game master alone, how to show it to the players, and that caves can be dug. The browser test shows the base to the players by its eye and leaves the ship in the hills hidden.

## The scene round the dam (0.2.0)

- **One press** puts down the wall, its lake's basin, both ends' buildings, the turbine halls below, the base and pad on the flood plain, and the ship in the hills, turned to lie along the river (`settle-dam.ts`, `settle-set.ts`).
- **A pack's own parts were not drawn on the ground.** Surface built every model from the base parts alone, so Heron's shaft and hangar were missing without a word. A built thing now carries the parts its packs bring (`packPartsOf`, `built-here.ts`), so a seat, which reads no packs, draws them too.
- **A long wreck kept the woods off a disc as wide as it is long.** They now come up to its sides (`covers`, `ground-built.ts`).
- **Known only to the game master**: a thing in a group may be `gm_only`; its place and itself are hidden as they are put down, and it is not in what players are sent.

## Owed

- Put 0.2.2 on the store once it is on main and live.
- Mines (the base maker's thread).
- True on a real graphics card.
- Ground cards redrawn live, when the renderer can.
