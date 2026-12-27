# Starship to Mars: craft (unofficial)

Free (Alex, 27 Dec 2026; ruling row `handover/decisions/0020-rulings-during-the-build/2026-12-27-starship-to-mars-pack.md`). **Not** built into SSE4. Alex publishes it himself. Not affiliated with or endorsed by SpaceX; no logo, photograph, video or drawing of theirs is used.

- Everything is written by `python3 scripts/starship-to-mars/build_craft.py` (`--check` in `scripts/check.sh`). Never edit it by hand.
- **Needs** nothing but the app's own parts. Load it alone to look inside the ships, or under `fan.starship-to-mars` to see them fly.
- **Published ships**: the third Starship as cargo ship, crew ship and tanker, its booster, and the whole rocket. Lengths, tankfuls and pushes are SpaceX's; empty weights are GCAT's; exhaust speeds are Wikipedia's and marked unverified, because SpaceX has not published them.
- **Our own**: the depot's shape, the Mars-only ship, the fuel works and the base. Each says so in its own description.
- **The Mars-only ship** answers one question: what would leaving out Earth's landing save? It has no flaps, no thick-air engines and no catch points, and it has legs: 111.4 t empty against 120 t.
- **How they land** (`lander`): on the belly, steered by rolling, then upright as the engines light. The belly's drag and lift are our estimates; nobody has published them.
