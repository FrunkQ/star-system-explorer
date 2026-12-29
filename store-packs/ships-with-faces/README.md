# Ships with faces

Eyes on the hull, and a small physics flow that says how a ship would feel. Alex, 27 Dec 2026: "we need this as the safe introduction to physics flows". A pack to add, never part of the app: without it no craft shows a face it was not given in the Shipyard.

- `pack.json` is written by `python3 -I scripts/build-ships-with-faces-pack.py` (`--check` fails when stale, and runs in `scripts/check.sh`). Never edit it by hand. The expressions are in `src/expressions.json`; what each number does is in `packages/renderer/src/faces/face-look.ts`.
- **The flow**, `fan.ships-with-faces.mood`: seven readings of a craft (heating, height, falling speed, weight felt, propellant left, arrived, damage) go through eight one-line rules to six feelings. The strongest picks the expression, by the `ladders` in the pack.
- **It starts at** `craft.drawn`, for each craft with a face, and only when a reading has moved enough to matter. It writes no fact: a face never changes a mass, a path or a landing.
- **Who wears one** (`wears`): the app's landers (the Turnstone and the Kittiwake) and the Dunlin. Real craft keep their real look. Any ship can be given or refused one in the Shipyard, under Paint and name.
- **The feelings are make-believe, ours.** The readings are the kernel's own.
- **The walk** in its `introduction` ("Ask a ship why it is frightened") goes from a landing to the rule behind the face and one number of it.
- Check: `node --test packages/ui-contract/test/craft-mood.test.ts`, `node tests/ui/ships-with-faces.e2e.mjs` and `node scripts/pack.mjs check store-packs/ships-with-faces`.
- Inspired by u/tengam15's Big Chart O' Expressions on Reddit. The faces are our own, drawn from numbers; nothing of the chart is copied or kept here.
