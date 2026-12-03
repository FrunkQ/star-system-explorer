# SP2 part 1: one layering rule for data, warnings first

Track SP (store packs design 7.1). Built 29 Nov 2026 by the thread "Build store packs in the app".

## What was wrong

Flows and boxes need an explicit `replaces` to override a lower pack's; data did not. Two packs defining one engine,
template, tag or scheme id let the higher one win silently (engines: `extend`, later over earlier), so a GM could not
see that one pack had overridden another's thing.

## What it does

- `sse_pack::layering(stack)` (`crates/sse-pack/src/layering.rs`) and the app's `layeringOf`
  (`packages/ui-contract/src/pack-layering.ts`): every thing two or more packs define **with different content**,
  bottom to top, and which wins (the highest, which is what every loader does today). The same id with the same
  content is one thing (the era rule). Which things carry ids is read from their shape, one rule for every family: a
  list of objects with string `id`s, or a map whose values are objects and whose keys look like ids, at the family's
  top or one level down (`templates/templates/outpost`, `engines/paper.orion`). Settings maps (keys like `albedo`) are
  not things.
- **Saying it is on purpose:** a pack names the thing in `replaces` with a path (`{"flow": "engines/acme.torch",
  "pack": "acme.drives", "range": "^1"}`). The kernel's `resolve` now takes such an entry as a data thing, checks
  that the pack named is lower in the stack at a fitting version (refused in words otherwise), and leaves flows alone.
- **One at a time** (`one_at_a_time` in `pack-contents.json`: calendar, vocabulary): several packs may carry one; the
  highest is in force, as `load_calendar` already does. Listed, never refused.
- **Packs screen:** under the stack, "Where packs overlap": each silent clash with the winner by title, and each
  one-at-a-time family with the pack in force (Traveller and Sol today together: "One calendar at a time: Sol today's
  is in force (also in Traveller)").

Nothing is refused for a clash. No hash moves (no field added to the manifest; `replaces` already existed).

## Checks

- `crates/sse-pack/pack-layering-cases.json`, six shared cases (clash said out loud; on purpose with `replaces`; same
  content is one thing; ids one level down; two calendars; settings maps are not things), run by the kernel and the
  app.
- A data `replaces` naming a pack not lower in the stack is refused in words; with it lower, the stack resolves.
- Every shipped pack (`packs/`, `store-packs/`) stacked together: no silent clash (absolute: the list is empty).
- Not looked at in a browser. Thirty-second eyeball: Workshop, Packs, add Sol today over a Traveller campaign, and the
  calendar line shows under the stack.

## Next (SP2 part 2)

Own-id names (a pack defines things only under its own id) with warnings, then refusals once the shipped packs are
moved, old ids kept as aliases; the campaign choosing which one-at-a-time thing is in force, written as a `replaces`
in its own pack; the clash shown in the preview before Add, not only on the stack.
