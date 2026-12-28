# For All Mankind: parts and craft (unofficial fan pack)

Free fan content (Alex, 26 Dec 2026; ruling row `handover/decisions/0020-rulings-during-the-build/2026-12-26-for-all-mankind-fan-pack.md`). **Not** built into SSE4, not featured, never sold. Alex sees it before it is published.

- `pack.json` is written by `python3 scripts/for-all-mankind/build_craft.py`, which reads `rocket-stacks.json` (written by `stacks.mjs` from the real rockets' own stage lists) and `goldilocks.json` (`rock.mjs`). `--check` fails when either is stale, and runs in `scripts/check.sh`. Never edit by hand.
- **Needs**: `sse.spaceflight-parts` (the real rockets, capsules and landers) and `sse.starship-parts` (tanks, radiators, girders). What the show flew that really existed is that real model, not a copy.
- **Parts**: what neither pack has, such as Pathfinder's engine, a plasma drive and a rotating wheel's rim; and copies of theirs dressed for this pack's ships (shape and surface only, every figure as it was).
- **Designs**: the show's invented ships, stations and bases, each in every state it is seen in: Jamestown as one module in 1973 and as a town later, Polaris the hotel and Phoenix the ship.
- **Goldilocks** is one of the app's own generated asteroids, laid out as a mine by `rock.mjs` from the kernel's answers in `rock-asked.json` (`ask-rock.mjs`), and grows from 2003 to 2012.
- **Ours**: every shape, and any size or weight that the show does not give. The show's own designs, logos and pictures are not copied. Names are the show's (Alex, 8 Dec 2026: "Keep the expanse ship names. Just fan content").
- **Known to be generous**: the plasma engine's thrust and exhaust are our guess at what the story needs.
- Check: `cargo test -p sse-kernel --test for_all_mankind_packs`, `node scripts/pack.mjs check store-packs/for-all-mankind-parts`.
