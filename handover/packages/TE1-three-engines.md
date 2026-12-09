# TE1: the three unused engines, part one (delete the suite coordinator, wire world stacks)

6 December 2026. Design: `handover/design/SSE4-three-engines-proposal.md` (accepted by Alex, "Yes to all").
Evidence: project files `sse4/audits/third-pass-reads/three-engines.md`.

## Done

1. **sse-suite deleted** (section 1). Nothing used it: no kernel op, no other crate, no TypeScript reached the
   coordinator; `suite.advance` and `suite.replay` were declared in its ops but existed nowhere (review thread confirmed).
   `NoLifeModel` keeps its `LifeSuite` calls and loses the K10 socket. Gone with it: `tests/golden/suite.json`, the
   engine row in `sse-wasm`, the harness entries, the bench chunk entry, one TP1 ledger line. The ownership rule stays
   as words in the time scales design (3.9); the rights check and determinism classes fold into TP8; outside-models and
   Evolution E9 say the socket returns shaped by the first real outside suite. No core golden moved.
2. **World stacks for every body** (section 3). `Kernel::world_stack` (`crates/sse-kernel/src/world_stack.rs`) builds
   the stack of any world on the chart from results the kernel already has. One builder: the shells life's habitat
   rules read come from `sse_life::world_life::stack` with the same reading the life pipeline uses (a test holds them
   equal), and the kernel adds the metal core and inner core from the interior's thermal history (`set_core`, which
   ends the rock above at the core's real top instead of halfway down), cloud decks from the weather block (a giant's
   at W-heights over its 1 bar level, over a "Deep envelope" shell), the main gas, the date (`age_myr`) and the datum.
   `read_world_stack {body}` serves it (`source: "built"`, `held` lists what it leaves out); a given `stack` is still
   checked. The six P4 fixtures no longer serve any screen: the `fixture` argument, `sse_world::fixtures()`, the name
   matching (`kestrel.worlds.json`, Sol's sheet ids as `world_fixture`) and the TypeScript copy of the ladder are gone.
   The fixture files stay: life's own scenario and goldens run on them.
3. `sse-world` gains text-valued `labels` on shells and features, `age_myr`, `datum`, `shell_at`, `set_core` and
   `add_cloud_deck`. When two boundary lines meet at one depth the deeper still wins but keeps what the shallower added
   (a liquid outer core's "dynamo on" above a solid inner core). Features stay children of the body, never of a shell,
   so a feature's address does not move when its shell changes (agreed with the collapse engine thread).
4. The Cutaway reads the built stack, re-reads after any change (an edit to a world reaches its cut), shows `held`,
   and says why when there is no stack.

## Goldens

Core: `tests/golden/contract.jsonl`, three of its four `read_world_stack` lines (the closed core sequence keeps its count; requests now: nothing asked, a Sol body in a
universe without Sol, the mock-up Kestrel's Tarn; the given stack unchanged). Area: new `tests/contract/areas/world-stack.json` and its golden (a grown Kestrel world built, a missing body refused).
Reason: the fixtures stopped serving; one deliberate reset. Area: `tests/golden/suite.json` deleted.

## Checks

`cargo test -p sse-kernel world_stack` (four tests, seen red with `set_core` and the ocean removed);
`node --test packages/ui-contract/test/world.test.ts`; `node tests/ui/cutaway.e2e.mjs` (Sol's Earth and Jupiter,
desk and phone; screens in project files `sse4/handover-screens/TE1-screens/`).

## Found, not fixed here

- **Earth has no inner core in the kernel**: the interior's thermal history (`CoreHistory`) gives `inner_core_km` 0 at
  every step for the catalogued Earth (real: about 1,220 km), so the Cutaway shows a "Liquid core, dynamo on". The
  stack shows the kernel's answer; the fault is in the core history (heat flow track).
- Venus's only deck is a water cloud at about 38 km: the rocky-world condensation walk has no sulfuric acid, so the
  real 48 to 70 km acid deck is missing (weather track; rocky clouds by stirring may take it).
- A giant's interior below its 1 bar level is one "Deep envelope" shell: no core is modelled.

## Next

TE2: placement scores each candidate with the kernel's own resolve on a scratch what-if, `place_preview` for WH8's
bands, then fold Reach it, "Could be" and `class_sample` into one solver and delete sse-place's private forward model
(proposal section 2), after the settings door's first package.
