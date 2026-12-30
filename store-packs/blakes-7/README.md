# Blake's 7: the Liberator (unofficial fan pack)

Free fan content (Alex, 25 Dec 2026; ruling row `handover/decisions/0020-rulings-during-the-build/2026-12-25-blakes-7-fan-pack.md`). **Not** built into SSE4, not featured, never sold. A pack for later: Alex decides when it is published, and takes it down if anyone objects.

- `pack.json` is written by `python3 -I scripts/build-blakes-7-pack.py` (`--check` fails when stale, and runs in `scripts/check.sh`). Never edit it by hand.
- **Ship**: the Liberator, built from Shipyard parts, with two parts of its own: the star drive (the green ball, faster than light) and the main drive, one in the tail of each pod, for ordinary flight (Alex, 30 Dec 2026). No weapons and no running lights.
- **Speed**: two rules, the programme's own scales. Standard by is hers: Standard by Twelve, her safe top, is 30,000 times light. Time Distort is the Federation's, half as fast for each number, so Time Distort 10 is 12,500 times light. The scales are the programme's; the light speeds are our reading, on a straight line. Its shape follows a side view of Gerard Duffy's model that Alex supplied; nothing is copied from the model.
- **The figures are ours.** Her proportions are the side view's. Her length, 305 m (about 1,000 ft), is the smaller of the figures given for her and is one number in the build script; the weight, fuel and thrust are ours, since the series gives none. The drive's 3 g is a choice that makes the ship fly, not a claim about the programme.
- Check: `cargo test -p sse-kernel --test blakes_7_pack` and `node scripts/pack.mjs check store-packs/blakes-7`. Bundle: `node scripts/pack.mjs bundle store-packs/blakes-7 <out>.json`.
- After "Blake's 7", created by Terry Nation for the BBC; the Liberator was designed by Roger Murray-Leach. Our own model, no art, text or model files from the series.
