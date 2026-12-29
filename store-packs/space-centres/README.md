# Space centres

The real launch sites, each building standing from the day it was built. Set the clock in a Solar System campaign, choose a site under "Here on this day" on the landing card, and you are put down beside it.

- Everything here is written by `python3 -I scripts/space-centres/build.py` (`--check` fails when stale, and runs in `scripts/check.sh`). Never edit it by hand.
- **Needs** `sse.base-sol`. The packs with rockets of their own (History of spaceflight, For All Mankind, Hail Mary) offer it as a companion; a rocket that stands at a pad is set on that pad's table.
- **What stands**: 146 pads, by the first and last launches of J. McDowell's catalogue, and the best-known assembly halls. Kennedy's 39A changes with the years: the Saturn V's tower, the Shuttle's fixed tower, then Falcon's low mount. Both Starbase pads have the tower that catches.
- **Marks**: *recorded* has a source, which the building's card names. *Estimated* is our guess, and says what is guessed. It is laid out to be known at a glance, not surveyed.
- No logos or insignia are drawn.
- Pads come from `scripts/space-centres/pads.json` (read from the catalogue by `read_pads.py`), better coordinates from `better-places.json`, and shapes from `pad_recipes.mjs`, which asks the launch pad builder (`packages/renderer/src/launch-pad.ts`).
- Check: `cargo test -p sse-kernel --lib space_centres`, `node --test packages/renderer/test/space-centres.test.ts`, `node scripts/pack.mjs check store-packs/space-centres`. Bundle: `node scripts/pack.mjs bundle store-packs/space-centres <out>.json`.
