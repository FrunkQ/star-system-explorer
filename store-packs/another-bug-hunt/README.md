# Another Bug Hunt: Samsa and its sixth world (unofficial fan pack)

Free fan content (Alex, 25 Dec 2026; ruling row `handover/decisions/0020-rulings-during-the-build/2026-12-25-another-bug-hunt-fan-pack.md`). **Not** built into SSE4, not featured, never sold. Alex decides when it is published.

- `pack.json` is written by `python3 -I scripts/build-another-bug-hunt-pack.py` (`--check` fails when stale, and runs in `scripts/check.sh`). Never edit it by hand.
- **Star system** (`systems`): Samsa. The adventure gives the name, a sixth world, and what the ground there is like. The star, orbits, sizes, air and seven other worlds are ours, and each figure says so. Climate, storms, ground, rivers and jungle are worked out and differ in every campaign.
- **Places** (`designs`, `groups`): on Samsa VI, "Put something here" offers "Samsa VI colony", which puts down the landing pad, Greta Base, Heron Station, the alien ship, and The Metamorphosis and a drop ship in orbit, in one press. Distances come from the adventure's walking and driving times at 10 km/h by carrier.
- **Needs**: `fan.mothership-ships` (The Metamorphosis), which needs `sse.starship-parts`. Add those two first.
- **Postcards** (`postcards.json`, taken in the app and read by the script): Samsa VI, The Metamorphosis, Greta Base, Heron Station, the alien ship. The first two draw live. The three on the ground show their kept pictures, because SSE4 cannot yet redraw a ground card; the places are only there once "Samsa VI colony" is put down.
- **From the base parts**: the pad, the lights, the base (`modular-base`) and the drop ship (`kittiwake`). This pack only names them.
- **Stand-ins**: Heron Station's layout is ours. The alien ship is an empty hull of our own size and shape.
- **Left out**: the dam, its lake and the spillways (SSE4 cannot yet hold water behind a wall), the tunnels, the storm on cue (storms come when the climate brings them), and the whole story. No creature, person or plot is told here.
- Neither the base nor the station is placed by the river the adventure draws: the ground is worked out, so pick a spot near one if you want it.
- Check: `cargo test -p sse-kernel --test another_bug_hunt_pack`, `node tests/ui/bug-hunt.e2e.mjs`, `node scripts/pack.mjs check store-packs/another-bug-hunt`. Bundle: `node scripts/pack.mjs bundle store-packs/another-bug-hunt <out>.json`.
- The publisher's third-party agreement (2020 text) is for signed, approved books, so nobody has signed it and the pack claims nothing under it: no logo, and never the words it reserves for licensed products. Alex takes the pack down if anyone objects.
