# For All Mankind: the timeline (unofficial fan pack)

Free fan content (Alex, 26 Dec 2026; ruling row `handover/decisions/0020-rulings-during-the-build/2026-12-26-for-all-mankind-fan-pack.md`). **Not** built into SSE4, not featured, never sold. Alex sees it before it is published.

Set the clock anywhere from 1969 to 2012, in a Solar System campaign, and each ship, station and base is where the story has it that day, as it was that day.

- Everything here is written by `python3 scripts/for-all-mankind/build_timeline.py` (`--check` fails when stale, and runs in `scripts/check.sh`). Never edit it by hand.
- **Needs**: `sse.base-sol`, `sse.spaceflight-parts`, `sse.starship-parts` and `fan.for-all-mankind-parts`. Not the real History of spaceflight: with both added you see both histories at once.
- **Flight logs** (`logs/`): one for each craft and base. Real rockets stand on their pads for three days and fly to the show's launch schedule.
- **Where to see it**: Roll call says who was in space and aboard what; the charts show the craft and their courses; a craft's card shows its model; the Surface screen offers "Here on this day" and puts you down beside a base.
- **Journeys** (`postcards.json`): six of the flights as postcards that ride their route. Each points at its flight log and copies nothing. Written by `node scripts/build-missions-set.mjs --pack=for-all-mankind`, which lists them.
- **Marks**: a date marked *authored* is the show's. *Estimated* is ours: the show gives many events only a year, and few places. Fine ground is drawn afresh in every campaign, so the same base can stand on a level floor in one and on a hillside in another.
- **Characters**: 22 of the show's own. Real people who appear in it are left out, and no death is recorded.

What the physics would not give the story:

- The fast trips to Titan (Kosmos-1, Sojourner-T) need far more than their tanks hold. They fly straight courses under steady thrust so as to arrive on the day.
- Ranger-2 could not turn a rock 1.1 km across. Goldilocks goes to Mars because the story says so.
- A few dates were moved by weeks where the show's would send a ship through the Sun.

Left out: the N3 rocket, military shuttles, unnamed mining claims and supply craft, and ships that were planned but never built.

- Check: `cargo test -p sse-kernel --lib for_all_mankind`, `cargo test -p sse-kernel --test for_all_mankind_packs`, `node tests/ui/for-all-mankind.e2e.mjs`, `node scripts/pack.mjs check store-packs/for-all-mankind`. Bundle: `node scripts/pack.mjs bundle store-packs/for-all-mankind <out>.json`.
