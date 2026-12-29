# Discord Special: Corona carriers

Five original ships for a star drive that has to be lit inside a star's corona and fed antimatter for two months afterwards. Asked for by Alex on 27 Dec 2026. The names, shapes and colours are ours; no ship stands for one in a book, show, game or model range. **Not** published: Alex decides, and credits are settled before it is.

- `pack.json` is written by `python3 -I scripts/build-corona-carriers.py` (`--check` fails when stale, and runs in `scripts/check.sh`). Never edit it by hand. It needs `sse.starship-parts`.
- **Long Way Down**, the plated carrier, about 950 m: lapped mirror plates over open side galleries with 28 lighters. Her heat blades fold flat for the dive.
- **Heavy Weather**, the racked carrier, about 800 m: a plough shield, twelve frigates on a square keel, four engines, and heat slabs that fold forward into the plough's shade.
- **What rides with them**: the gallery lighter, the rack frigate Cold Shoulder, and the antimatter tender Handle With Care, which can drop its flasks.
- **What the drive asks for**, from the worked example in `handover/design/SSE4-parts-yard-design.md` (17.4 and 18): 1 TW for 61 days is 59 kg of antimatter and matter; a hundredth of it left as heat needs about 19,400 m² of blade at 1,500 K, counting both faces. Both carriers hold and shed that, and the test checks it.
- **The rule**, `sse.corona-carriers.corona-drive` (`ftl_rules`): lit within 3 radii of a star, 43 times light, antimatter by the parsec, and a ship drops out where it is if the stream stops. Both carriers are listed for the voyage planner (`nav_ships`): about 2.3 parsecs on full flasks, and nearly three days of falling to the star first.
- **Not modelled**: the cost that climbs past 43 times light (the speed is simply the drive's), and the light the hull takes in the dive is only a limit the pack states.
- Check: `cargo test -p sse-kernel --test corona_carriers_pack` and `node --test packages/renderer/test/corona-carriers.test.ts`.
