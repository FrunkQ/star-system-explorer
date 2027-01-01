# Hail Mary: Tau Ceti and 40 Eridani (unofficial fan pack)

Free fan content (Alex, 19 and 20 Dec 2026; ruling row `handover/decisions/0020-rulings-during-the-build/2026-12-25-hail-mary-fan-pack.md`). **Not** built into SSE4, not featured, never sold. Built and checked here; Alex decides when it is published. Plan: "Jungle drop and golden shot", section 10, in the project files.

- `pack.json` is written by `python3 -I scripts/build-hail-mary-pack.py` (`--check` fails when stale, and runs in `scripts/check.sh`). Never edit it by hand.
- **Star systems** (`systems`, opened from Make a system, "From your packs"): Tau Ceti with Adrian, the three other worlds once claimed there, ALMA's belt of debris, and an ice giant of ours, Shepherd, that would keep the belt's inner edge clean; 40 Eridani with Erid, the book's Threeworld, and Planet Two and Planet Four, ours. An invented world is light enough, and far enough out, not to have been seen, and the kernel's own checks say each system lasts. Earth's home is the Solar System pack (`requires`: `sse.base-sol`). A figure the book does not give is worked out from the ones it does, or is ours and says so in its source.
- **Living layers** (`weather_blooms`): Taumoeba (green) and Astrophage (dark red) hang in Adrian's air as coloured, patchy layers. Any pack can add its own.
- **Ships**: the Hail Mary, the Blip-A, the two docked, the two side by side, and the beetle (one design, flown four times as John, Paul, George and Ringo), each a build of Shipyard parts with its weight and thrust from the kernel's sums. The Hail Mary's centre slides out on its cables, swings across them and turns for one g. Side by side, the two turn like wheels on one axle, each about its own middle, with a tube straight across from her crew section that can be let go and joined again. The Blip-A shows no running lights, alone or docked: her crew are blind. Docked, the Hail Mary keeps four lamps of her own.
- **Sets in orbit**: "The two ships, met" and "The Hail Mary and her four beetles", put up in one press at a world, for a scene of your own.
- **Postcards** (`postcards.json`, made by `node scripts/build-hail-mary-postcards.mjs` in the built shell, never by hand): "Hail Mary, in order", seventeen cards. Of the thirteen of ships, nine show them in orbit, one in Adrian's air and three between the stars, in place: each card carries its ships and their world, so it opens wherever this pack is. Five of them ride their own flight (out to Tau Ceti, the Blip-A coming over, the parting, the beetles leaving, on to 40 Eridani), written by `--rides` from the logs on the cards. What they cannot show yet is below.
- **Shape**: after the film. The Blip-A's rods are about 300 m, the film's look beside the Hail Mary; the book gives 139 m.
- **Where we part from the book**: the flights keep the book's times and carry the fuel relativity asks for, about 41,500 t for the Hail Mary against the book's 2,000 t. The Blip-A's is about 998,000 t against 31,000 t. The breeding layer's height is set by its pressure; the book's height does not fit its own gravity.
- **Erid's day**: the book's 5.1 hours is on its card, but SSE4's tides say a world this close to its star stopped turning long ago, so its weather is that of a world with one face to its star. The rule is the engine's for every world and is left alone here.
- **How sure we are**: the book's figures were read on the readers' wiki and in summaries, not in the book. Each one, and what to check before publishing, is in `BOOK-FIGURES.md`.

## The story, and what waits

Nothing here is staged. A beat SSE4 cannot do truly has no card until it can; its place in the order is kept here.

| # | Beat | Card | Waits for |
|---|---|---|---|
| 1 | The Hail Mary, ready to leave, and one of her four beetles | `leaving`, `beetle` | |
| 2 | Earth to Tau Ceti, both clocks running | `under-way` | |
| 3 | Arrival at Tau Ceti | `tau-ceti` | |
| 4 | The Blip-A | `blip-a` | |
| 5 | The Blip-A comes over and the two join | `coming-over` | |
| 6 | The Hail Mary splits and turns for weight | `spinning` | |
| 7 | The two made fast; then, as in the film, the Hail Mary lets out her line and spins, the Blip-A matches her and the tube joins again | `docked`, `turning-apart`, `turning-together` | cards for the moves between: letting go, matching and joining again while turning can be played now |
| 8 | Astrophage, built as blocks | none | Orac's second showcase (ND9). The blocks go into this pack, ready made, under `provides` beside the fuel |
| 9 | Adrian | `adrian` | |
| 10 | The sampler let down on its chain, and the ship shaken by the rough air and the chain's pull | `sampling` | the living part, ND9 |
| 11 | The two part, each for home | `parting` | the Blip-A's own flight home |
| 12 | The beetles leave the speeding Hail Mary, engines firing; she turns, burns and is gone (Alex, 27 Dec: the close) | `beetles-away`; `turned` | |
| 13 | 40 Eridani, and Erid | `forty-eridani`, `erid` | |

The Blip-A stays in orbit round Tau Ceti, 0.8 au out, and never comes to Adrian: the two ships meet there, turn there and part there, and Rocky goes to Adrian aboard the Hail Mary (Alex, 31 Dec 2026). How far out she waits is ours. The card before leaving stands over Earth. The three between the stars are flown: the voyage planner's own legs between the real places of the Sun, Tau Ceti and 40 Eridani, her engines shut off on the way home, the beetles let go there. Over Adrian the Hail Mary is held by the form on her own card, with what it starts from: leaning 30 degrees, the sampler at the heart of the living layer, 20 t of fuel aboard, a chain 40 mm thick and 300 kg on its end. How the chain hangs, how fast she goes to hold it there and how hard she is shaken are the kernel's sums (`handover/packages/HL1-hanging-line.md`). The weights, thrust and exhaust are the Shipyard's for each design. One setting is ours: nothing is kept back in the tanks.

The cards run in the story's order on the universe's one clock, and the wall says how long after the last each one is ("6.6 years later"), read from their dates. She leaves in November 2026 and stops at Tau Ceti when her own leg ends, 13.1 years on; the flight to 40 Eridani ends when its leg does. The days spent at Tau Ceti, 35 to the meeting, six more to the sampling and one of Adrian's years from the meeting to the parting, are ours: the book's were not checked.

## Where the stars are

Measured, not the book's: from Gaia, read on Wikipedia, and the same within half a percent in the HYG catalogue (Hipparcos). The pack gives these figures, so each star stands at its measured place and the distances between them are the real ones.

| Star | Right ascension, declination (J2000) | Parallax, mas | From the Sun |
|---|---|---|---|
| Tau Ceti | 01 44 04.08, -15 56 14.9 | 273.8097 ± 0.1701 | 11.91 light years |
| 40 Eridani A | 04 15 16.32, -07 39 10.3 | 199.6080 ± 0.1208 | 16.34 light years |

The two are 10.08 light years apart.

## Checking and bundling

- Check: `cargo test -p sse-kernel --test hail_mary_pack`, `node scripts/build-hail-mary-postcards.mjs --check`, `node tests/ui/pack-systems.e2e.mjs` and `node scripts/pack.mjs check store-packs/hail-mary`. Bundle: `node scripts/pack.mjs bundle store-packs/hail-mary <out>.json`.
- After "Project Hail Mary" by Andy Weir: facts and figures in our own words, our own models after the film's designs, no text, art or model files from the book or the film. Alex takes it down if anyone objects.
- The Hail Mary's proportions were studied from Rob's meWho page (https://www.mewho.com/pphm/) and the model by Quake it shows (CC BY 4.0). Nothing was copied from the model; both are credited in the pack.
