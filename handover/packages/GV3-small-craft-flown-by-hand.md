# GV3: helicopters, ornithopters and jet packs, flown by hand

Thread "Model Mars rovers and future vehicles", 31 Dec 2026. Alex: "Ornithopters, helicopters, person jet packs". Driving by hand was allowed on
27 Dec; these words are read as allowing it for small craft over the ground too. Ships are still never flown by hand.

## Done

- **What each can do is worked out where it stands**: blocks `sse.fly.*` joined by `sse.base.small-flight`, from the craft's own blades, wings or
  jets and the world's gravity and air. A helicopter flies on Earth, not on the Moon ("There is no air here for it to push on"); wings that beat
  need thick air; Ingenuity's own figures come out flying on Mars. Shown in the chain and editable like any other block.
- **Flying**: get aboard as with a rover. Space or Up climbs, C or Down comes down, the arrows go and turn; let go and it hangs still. It climbs over
  rising ground, will not go through what is built, will not settle on water, says how long it has left and comes down on its last twentieth. Get out
  brings it down first. The way it flew is in the log with its height (`flew_m`); one Undo takes it back. Players see it go.
- **Ten craft**: in base parts the Heron (helicopter), Strekoza (Soviet, two rotors one over the other), Bat (ornithopter for thick air), Flea (rocket
  pack for small worlds) and Bee (one person, two fans); in Space Opera the Gannet (ornithopter) and the Cricket (jet pack); Cranefly (Mars,
  Starship to Mars), Kingfisher (Another Bug Hunt), Grasshopper (For All Mankind).
- **Blades turn and wings beat** while it is in the air.
- **Bases park them** by the pad (`fly`) or a door (`hop`), only where they could fly.

## Where

- `packages/renderer/src/fly.ts` (pure), `packages/views/surface/src/driving.ts` (`Flight`), `scripts/spaceflight/flying_vehicles.py` (shapes, figures, `check()`
  that each flies in the place it was drawn for).
- Tests: `packages/renderer/test/flying.test.ts`, `ground_constructs_tests.rs`, `tests/ui/flying.e2e.mjs`.
- Fudges: GV3-blades, GV3-hand, GV3-craft, GV3-words.
- Goldens: two new files, `tests/golden/reach/G/sse.fly.*.txt`, for the two new blocks. `contract.jsonl` is unchanged.

## Owed

- A person in the packs: they fly empty. Ingenuity as one to fly. Wind that pushes them. Their sound. True on a real graphics card.

## Joined with the docks and boats (WC1)

Flyers count among the few vehicles a base has (one, and one more for every 40 people), so a small base rarely keeps one: a town in
air does, by its pad. The dated bases of For All Mankind and Starship to Mars come out with none, and those two packs are unchanged.
