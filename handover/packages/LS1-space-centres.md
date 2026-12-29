# LS1: space centres, and a launch pad for any base

Alex, 27 Dec 2026: "can we use our base tool to actually model the space centres for all the packs - so they have a launchpad?"

- **The pack**: `store-packs/space-centres`, written by `scripts/space-centres/` (its README has the how). One shared pack; others suggest it.
- **A rocket stands on its pad** (`standThings`, `ground-built.ts`): whatever stands within a pad's slab is put on the top of its table (`tableOf`: a part with roof `launch-mount` or `launch-ring`), not on the soil. Any pack's pad and any pack's rocket.
- **Any base can ask for a launch pad**: `BaseOrder.launch`, the "Launch pad" tick in the base maker. Made-up worlds get theirs this way.
- **General parts** added to base-parts: `works-assembly`, `works-hangar`, `works-hall`, `works-control`.
- **A world carries a list of finer ground patches** (`patches` in `packs/base-sol/ground/ground.json`; `Patch` in `measured.rs`), where it had room for one. A patch reads its files the first time ground inside it is asked for. The kernel names files, the shell fetches them, so later tiles from storage need no second system. Florida's coast (76 m, 30 km round, about 200 KB) is the second, after Everest; Texas round Starbase (about 190 KB) the third. The steps to add one: `scripts/build-real-detail.py`'s heading, then the files into `crates/sse-builtin/on-demand.txt` and an entry in `patches`. Agreed ceiling for now: a dozen, about 200 KB each, only where a site stands wrong without one.
- **An answer made while a file is still to come is not kept**: `sse_kept::partial()` marks it, `fetch` and the atlas's own caches look.
- **Both Starbase pads** have the tower with catching arms (`look: "catch"`, LP4); each tower's height and arm length, and how sure they are, are in `CATCH` in `pad_recipes.mjs`.

## Traps

- One lands `beside_m` off a thing towards the equator, unless its row says which side is open (`beside_deg`). 39A and 39B have their crawler ramp to the south: landing there stood you inside it (mended 28 Dec 2026). How far off comes from the height, so the whole tower is in view from where one first stands, up to 70 m nearer than the lander. Give a new pad with something long beside it a `beside_deg`.
- The first ask inside a patch answers from the globe and lists the files as wanted; the worker fetches them and asks again. Code that keeps ground of its own must compare `sse_kept::partials()` before and after.
- Outside a patch, the globe's made-up roughness still raises false islands on a shallow sea shelf. A patch must reach past what the eye sees.
- Chart style on the ground does not draw built things; look in True or Wireframe.
- Two or more logs may share one assembly. Every date is seconds from J2000 noon.

## Owed

- A second True look on the PC once Earth's green is mended (first look 29 Dec 2026: the pads stand right, the land round them is bare sand).
- The real coast at the other seaside sites that stand wrong without one.
- (Last done 29 Dec 2026, pack 0.1.3: one new pad, Taiyuan LC16A.) `read_pads.py`, then `pad_recipes.mjs` and `build.py`, again whenever `store-packs/sol-today/catalogue.json` is refreshed.
