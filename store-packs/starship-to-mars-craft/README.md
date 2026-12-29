# Starship to Mars: craft (unofficial)

Free (Alex, 27 Dec 2026; ruling row `handover/decisions/0020-rulings-during-the-build/2026-12-27-starship-to-mars-pack.md`). **Not** built into SSE4. Alex publishes it himself. Not affiliated with or endorsed by SpaceX; no logo, photograph, video or drawing of theirs is used.

- Everything is written by `python3 scripts/starship-to-mars/build_craft.py` (`--check` in `scripts/check.sh`). Never edit it by hand.
- **Needs** `sse.spaceflight-parts`, which holds the third Starship and its booster as they flew. Load the two to look inside the ships, or under `fan.starship-to-mars` to see them fly.
- **Published ships**: the third Starship as crew ship and tanker, built on the flown ship's own hull, tiles, flaps and engines (`scripts/spaceflight/starship.py`); the cargo ship, the booster and the whole rocket are that pack's. The longer fourth ship, the depots and the Moon lander are drawn with the same shapes, so a mend to one mends them all. Lengths, tankfuls and pushes are SpaceX's; empty weights are GCAT's; exhaust speeds are Wikipedia's and marked unverified, because SpaceX has not published them.
- **Announced**: the fourth Starship as cargo ship, tanker, booster and whole rocket, from SpaceX's table of versions. Its empty weights, the number of booster engines and the push of each engine are ours.
- **For Mars and the Moon**: the published ship on legs, for cargo and for crew, with its heat tiles kept; and the Moon lander NASA has ordered, with no tiles and no flaps. The ship a tower catches has no legs. A leg folds up in flight (`states`); the landing film draws it down all the way.
- **What the legs weigh**: 2.5% of what lands on Mars, between NASA's 2% for the Moon and 4% for Earth, so 5.6 t for the third ship and 8.9 t for the fourth. Nobody has published their weight.
- **The Moon lander's ring of 24 landing engines** stands 34 m over the ground. Its place follows the published pictures; its push, 45 kN each, is ours: twice the lander's weight on the Moon at touchdown.
- **The depot** is white insulation over the whole hull but its dark tail, after SpaceX's published picture, with filling points along its back.
- **Our own**: the Mars-only ship, the fuel works and the base. Each says so in its own description.
- **The Mars-only ship** answers one question: what would leaving out Earth's landing save? It has no flaps, no thick-air engines and no catch points, and it stands on the same legs: 112 t empty against 125.6 t.
  - **Why four engines, when the fourth Starship has nine?** The fourth needs 2,700 t of push because it leaves its booster with 2,300 t of propellant and 200 t of cargo. Ours is filled in orbit and on Mars. Full for the way home it weighs about 807 t, 3.0 MN on Mars, and four engines give 10 MN. It lands on three, so one is spare. More would be dead weight.
  - **Is it still worth having beside the fourth?** Not for taking cargo out: the fourth burns about 4.4 t in orbit for each tonne it carries to Mars, ours 4.9, the third 5.6. For coming home, yes: it needs about 675 t made on Mars against about 900 t for the fourth and 800 t for the third, and making propellant there is the slow part.
  - **Not checked**: its one climb from Earth on four engines, which would be slower than the published ship's.
- **How they land** (`lander`): on the belly, steered by rolling, then upright as the engines light. The belly's drag and lift are our estimates; nobody has published them.
