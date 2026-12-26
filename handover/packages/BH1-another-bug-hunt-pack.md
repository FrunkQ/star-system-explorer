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

- Four cards, kept in `store-packs/another-bug-hunt/postcards.json`. The ground pictures were taken by software drawing with the plants forced on (the basic tier draws none), at the place "Find a place" chose in the sample universe, 8.46 S, 40.77 W, six hours before a tropical cyclone that brings 63 mm of rain a day. Nothing in them was painted in afterwards.
- A ground card keeps the place and the time of day, not where the walker stood: "Go there" lands at the site.

## Owed

- DM1: the dam between Heron Station and the radio tower, with its lake (Alex, 26 Dec 01:40: pack first, then the dam).
- True on a real graphics card.
- A postcard of the drop ship coming down, once the armoured Kittiwake is on main.
- Ground cards redrawn live, when the renderer can.
