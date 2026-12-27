# Longburn fleet

An original fleet for a Solar System of torch ships, asked for by Alex on 27 Dec 2026. The names, shapes and colours are ours; no ship stands for one in a book, show or game. **Not** published: Alex sees it first.

- `pack.json` is written by `python3 -I scripts/build-longburn-fleet.py` (`--check` fails when stale, and runs in `scripts/check.sh`). Never edit it by hand. It needs `sse.starship-parts`.
- **Three ways of building**: the Tharsis Compact (Mars) slim and swept in chalk and sea green; the Meridian Authority (Earth) wide and heavy in plum, slate and brass; the Free Rocks (the Belt) bare truss and borrowed parts in brick and saffron.
- **First six**: Kingbird (torpedo frigate), Bright Idea (racing pinnace), Weight of Evidence (battleship), Slow Orchard (generation ship), Patient Margaret (ice hauler), Second Mortgage (rock hopper).
- **Second six**: Long Division (heavy cruiser), Short Notice (troop carrier), Letter of the Law (patrol destroyer), Duchess of Elsewhere (passenger liner), Finders Keepers (salvage tug), Previous Owner (patched-up gunship).
- **One part of its own**, the torch drive, which is fiction and says so. It throws water heated by deuterium, and each ship carries tanks for both.
- Check: `cargo test -p sse-kernel --test longburn_fleet_pack` and `node --test packages/renderer/test/longburn-fleet.test.ts`.
