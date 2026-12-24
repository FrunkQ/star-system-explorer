# CT1 and CT2: what starts a physics chain, and starting one of your own

Asked by Alex, 23 Dec 2026: "The physics chains need a clear indicator of what starts them", and "a user can use any
existing trigger to trigger their own flow?" Design: `handover/design/SSE4-chain-triggers-design.md`, sections 2 to 5 and 6A.

## What there is now

- **One list of start points**, `sse_physics::starts::TABLE`: seven rows, each with its words. A flow's `starts` names the
  points it starts at, each with an optional `when` in the boolean language story rules use. The language moved from
  `sse_sift` to `sse_core::predicate` so physics can read it. A flow that names a point there is none of does not load.
- **Callers ask.** Formation, the light model, the place model, the page and True's picture run a flow only through its
  start point, and its condition decides which of its values are given. The five conditions that were written in code are
  pack data now. `flow_starts` says all of it in words; the flow editor's header shows it, with when the flow last ran for
  the world on the bench and "Run now for this world" (command `run_flow`), which changes nothing.
- **A chain of one's own** is two items of a change set: `make` a `chain` from a flow or one block, and `attach` it. It is
  `local.*`, reads any number fact of its thing or of what that circles (`parent.<fact>`), and publishes only new kinds,
  `<chain id>.<name>`. It is refused at the draft, in words, when it could never start. `own_chains` runs those that start
  at a point; the screen asks when it reaches that point, and the card shows what they gave under "From your physics".
- **One door.** The form in the flow editor, the command `start_chain` and Orac's `chain` target all write the same items.

## Judgements

- `world.placed` and `asked` are not offered to a person's own chain. Nothing in the app reaches `world.placed` yet
  (only tests run the place model), and a chain that starts nowhere is not attached.
- A chain that needs a whole climate (a copy of `world-climate`) cannot be attached: no start point gives one.
- A replacement of a shipped flow that says nothing of starts keeps the starts of the flow it replaces.
- **planet-climate's class tag became physics**: "not a gas giant" is now "its infrared optical depth is known". Only a
  giant with a known optical depth can change on the page. The sample Kestrel system has none, and no shipped scene moved.
- `resolved_system` did two things in one body. What it works out of the worlds and adds to their facts is now
  `adopt::work_out_facts`, asked by `own_chains` too, so a chain reads the numbers the card shows.

## Checks

- Each start point runs exactly the flows that declare it, held both ways: the kernel's by `starts_tests.rs`, the screen's
  by `flow-starts.test.ts`, the flows named one by one. A false declaration and a condition that never holds are both
  tried, and both are seen.
- `own_chains_tests.rs`: a chain runs at each point it may pick and only there (Earth's escape speed, 11,186 m/s); its
  condition and `parent.` reads; four refusals; a copy of a shipped flow finds its facts by itself.
- `shell.e2e.mjs` makes one in the browser, reads it on the star's card and withdraws it.

## Goldens

No answer moved. The core contract runs on its own frozen packs; `areas/physics-creator.jsonl` only gains the new cases.
