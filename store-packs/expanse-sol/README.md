# The Expanse: Sol, 2351 (unofficial fan pack)

Free fan content (Alex, 8 Dec 2026; ruling row `handover/decisions/0020-rulings-during-the-build/2026-12-08-expanse-fan-pack.md`). Published on Explorers by Alex, **not** built into SSE4, not featured, never sold. Plan: `handover/design/SSE4-expanse-pack-plan.md`.

- `src/ships.json`, `src/places.json`, `src/factions.json` are the authored tables: facts and figures from the Expanse RPG first (Core p., AB p., GIJ p., SO p.), then the novels, then the TV series, in our own words with a source and a confidence (H, M, L) on every row, and our own one-line jokes. Edit these.
- `pack.json`, `ships.json`, `places.json`, `factions.json` at the top are built by `python3 -I scripts/build-expanse-pack.py` (`--check` fails when stale). Never edit them by hand.
- Ships are `sse.design/1` designs. The 62 warships (frigate, destroyer, cruiser, battleship) and ice haulers are builds of parts (`made.build`): crew decks, a water tank, the pack's Epstein drive, PDCs, torpedo tubes and rail guns, with masses from the kernel's sums. The rest keep `made.stated` figures for now: mass follows Core p.115's two masses (length cubed through a 500 t, 45 m frigate). The Epstein drive's 5,000 km/s exhaust and a warship carrying its own dry mass in water are our picks, marked authored.
- Start date: 1 March 2351, just after Eros falls into Venus, the RPG's default campaign start (Core p.227; the day is ours). Ships lost before then (Canterbury, Donnager, Scopuli) are kept, marked `lost`; ships from later books are `not-built`; ships only seen beyond the Ring are `beyond-ring`.
- `palette.parts` holds the Expanse-only parts (Epstein drive, PDC, keel rail gun, torpedo tube); the realistic parts wait for the Yard's Inner system and Fusion sets.
- Places and ships are not yet placed in a universe or flying: placing needs the campaign file (plan 6A) and flying needs standing orders (design "Ships that fly by role", RO1 and RO2).
- Bundle: `node scripts/pack.mjs bundle store-packs/expanse-sol <out>.json`. Check: `cargo test -p sse-kernel --test expanse_pack`.
- Research notes behind the tables (facts with page references, never committed): project files `sse4/expanse/`.
