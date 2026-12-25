# Hail Mary: Tau Ceti and 40 Eridani (unofficial fan pack)

Free fan content (Alex, 19 and 20 Dec 2026; ruling row `handover/decisions/0020-rulings-during-the-build/2026-12-25-hail-mary-fan-pack.md`). **Not** built into SSE4, not featured, never sold. Built and checked here; Alex decides when it is published. Plan: "Jungle drop and golden shot", section 10, in the project files.

- `pack.json` is written by `python3 -I scripts/build-hail-mary-pack.py` (`--check` fails when stale, and runs in `scripts/check.sh`). Never edit it by hand.
- **Star systems** (`systems`, opened from Make a system, "From your packs"): Tau Ceti with Adrian, 40 Eridani with Erid. A figure the book does not give is worked out from the ones it does, or is ours and says so in its source.
- **Living layers** (`weather_blooms`): Taumoeba (green) and Astrophage (dark red) hang in Adrian's air as coloured, patchy layers. Any pack can add its own.
- **Ships**: the Hail Mary, the Blip-A, and the two docked, each a build of Shipyard parts with its weight and thrust from the kernel's sums. The Hail Mary's centre slides out on its cables, swings across them and turns for one g. Docked, the two turn together with the line out.
- **Shape**: after the film. The Blip-A's rods are about 300 m, the film's look beside the Hail Mary; the book gives 139 m.
- **Where we part from the book**: the flights keep the book's times and carry the fuel relativity asks for, about 41,500 t for the Hail Mary against the book's 2,000 t. The breeding layer's height is set by its pressure; the book's height does not fit its own gravity.
- **Erid's day**: the book's 5.1 hours is on its card, but SSE4's tides say a world this close to its star stopped turning long ago, so its weather is that of a world with one face to its star. The rule is the engine's for every world and is left alone here.
- **How sure we are**: the book's figures were read from published summaries, not the book itself. Check them against the book before publishing.
- Check: `cargo test -p sse-kernel --test hail_mary_pack` and `node scripts/pack.mjs check store-packs/hail-mary`. Bundle: `node scripts/pack.mjs bundle store-packs/hail-mary <out>.json`.
- After "Project Hail Mary" by Andy Weir: facts and figures in our own words, our own models after the film's designs, no text, art or model files from the book or the film. Alex takes it down if anyone objects.
- The Hail Mary's proportions were studied from Rob's meWho page (https://www.mewho.com/pphm/) and the model by Quake it shows (CC BY 4.0). Nothing was copied from the model; both are credited in the pack.
