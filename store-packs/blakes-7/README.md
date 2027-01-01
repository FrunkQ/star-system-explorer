# Blake's 7 (unofficial fan pack)

The pack is called just "Blake's 7", a fan pack (Alex, 1 Jan 2027). The Liberator is one of its ships, never its name.

Free fan content (Alex, 25 Dec 2026; ruling row `handover/decisions/0020-rulings-during-the-build/2026-12-25-blakes-7-fan-pack.md`). **Not** built into SSE4, not featured, never sold. A pack for later: Alex decides when it is published, and takes it down if anyone objects.

- `pack.json` is written by `python3 -I scripts/build-blakes-7-pack.py` (`--check` fails when stale, and runs in `scripts/check.sh`). Never edit it by hand.
- **Designs**: the Liberator, the London, the Scorpio, a Federation pursuit ship and Federation Space Command (Alex, 31 Dec 2026). Parts the Shipyard lacks are the pack's own, each with a shape of its own (`sse.form/1`).
- **The Liberator** has no weapons, no running lights and no green nozzles on her pods: each ends in a plain cap over its main drive. Her green ball is the star drive, halved by one pointed band. The Scorpio's guns are shape only. The other four leave their lights as any build has them, which light their rooms too.
- **Sizes**: the programme gives none that we could find. Pages were read as search summaries, not opened.

  | Design | Used | Where from |
  |---|---|---|
  | Liberator | 305 m | Alex's choice; fans say 197 to about 900 m |
  | London | 54.24 m | Gerard Duffy's scale sheet; others 20 to 55 m |
  | Scorpio | 60 m | ours, the middle of fans' 34 to 103 m |
  | Pursuit ship | 40 m | a guess: room for three on two decks; fans say 24 to 500 m |
  | Space Command | 114 m across | a guess: 1 g at the rim at four turns a minute |

- **Postcards**: `postcards.json`. All five, side by side: the ships in orbits a few hundred metres apart, seen from 1.6 km through a long lens, so they are at one scale. The page "How big are they?" has the same sizes as the table above. New Year 2027, from Space Command: midnight UTC at the start of 1 January 2027, Space Command close by, the Liberator against the sunrise (Alex, 31 Dec 2026). Taken in the app; both ships are in real orbits at that second. Its stamp is a square cut from the finished picture.
- **Speed**: two rules, the programme's own scales. Standard by is hers: Standard by Twelve, her safe top, is 30,000 times light. Time Distort is the Federation's, half as fast for each number, so Time Distort 10 is 12,500 times light. The scales are the programme's; the light speeds are our reading, on a straight line. The Liberator's shape follows a side view of Gerard Duffy's model that Alex supplied; nothing is copied from the model.
- **The figures are ours.** The Liberator's proportions are the side view's. Her length, 305 m (about 1,000 ft), is the smaller of the figures given for her and is one number in the build script; every weight, fuel and thrust is ours, since the series gives none. The drive's 3 g is a choice that makes the ship fly, not a claim about the programme.
- Check: `cargo test -p sse-kernel --test blakes_7_pack` and `node scripts/pack.mjs check store-packs/blakes-7`. Bundle: `node scripts/pack.mjs bundle store-packs/blakes-7 <out>.json`.
- After "Blake's 7", created by Terry Nation for the BBC; the Liberator was designed by Roger Murray-Leach. Our own model, no art, text or model files from the series.
