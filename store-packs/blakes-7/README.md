# Blake's 7: the Liberator (unofficial fan pack)

Free fan content (Alex, 25 Dec 2026; ruling row `handover/decisions/0020-rulings-during-the-build/2026-12-25-blakes-7-fan-pack.md`). **Not** built into SSE4, not featured, never sold. A pack for later: Alex decides when it is published, and takes it down if anyone objects.

- `pack.json` is written by `python3 -I scripts/build-blakes-7-pack.py` (`--check` fails when stale, and runs in `scripts/check.sh`). Never edit it by hand.
- **Ship**: the Liberator, 212 m, built from Shipyard parts, with one part of its own, the stardrive, a black rippled ball.
- **The figures are ours.** The series gives no consistent length, weight or thrust. The drive's 3 g is a choice that makes the ship fly, not a claim about the programme.
- Check: `cargo test -p sse-kernel --test blakes_7_pack` and `node scripts/pack.mjs check store-packs/blakes-7`. Bundle: `node scripts/pack.mjs bundle store-packs/blakes-7 <out>.json`.
- After "Blake's 7", created by Terry Nation for the BBC; the Liberator was designed by Roger Murray-Leach. Our own model, no art, text or model files from the series.
