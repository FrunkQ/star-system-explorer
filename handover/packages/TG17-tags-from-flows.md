# TG17 tags from flows

Thread "Tag worlds with features physics finds". Alex, 1 Jan 2027: features' tags come back as a chain's result, never as what draws them (13:43 UTC); "these should be done in the flows - add a box to add a tag to the entity... the tag manipulation are more general flow blocks" (16:52), "so it obvious and users can fine tune" (16:52). Spelling tidied.

## What changed
- Two logic blocks, `tag.add` and `tag.remove` (`sse-logic` blocks.rs, `sse-flow` tags.rs). One input, `value`: a number, which must be above the block's setting `above`, or a flag (`config.shape: "flag"`). `config.tag` is the tag; `config.unit` gives the limit a unit (SI without one), and then the value must be in it. `above` is a node setting, so the flow editor changes it as it does any number.
- A tag is a flow's result and never its publish. `Evaluation::tags` says what the blocks said and the value they went by. `starts::note_tags` keeps it by flow, thing and date; `starts::tags_said` reads it at a date, each flow by its run nearest that date.
- Every reader of tags (`tags_in`, Find's sifters, players' scenes, `tagged_state`) asks `flow_tags::tags_on`, so they cannot disagree: rules and flows put tags on, a `tag.remove` takes one off whoever put it on, and the GM's own word beats both. A rule, or a chain later in id order, may ask for a flow's tag.
- `tags_in` takes `at_s` (the campaign's now without one). A flow's tag is `by: "flow"` with `flow`, `at_s` and `why`.
- A flow that only tags and publishes nothing starts like any other.
- A pack's flow may name only a tag some pack declares. The campaign's own flows name the campaign's own tags, whose list is in the record.
- **A flow the kernel runs itself may hold the kernel's blocks.** Before, a `logic.*` or `tag.*` block added to one of the app's own flows at a start point (the tides, a world's field) stopped the kernel: it was compiled with them and run without them. `Blocks::flow_registry` carries what it was compiled against.
- Joined with TG16: a tag typed in the flow editor is looked for in groups turned off too, since off is for the eye only.
- Flow editor: a tag block reads "Add tag: Long year"; "Add a tag from this" and "Change this tag" draft it (`TagForm.svelte`); it says whether it is on for the world on the bench. Card: "Found by the flow ..., for <date>", with a way to the flow.

## Settled here
- The physics wall stands: the physics that ships may put a tag on, and never reads one (`GAME_READERS`).
- Several runs of one flow for one thing in one call (one for each vent) say all that any of them says; the highest value is the one shown.
- A chain that loops (CT3) is noted only once it has settled.

## Not done
- Notes live with the kernel that ran the flow. What the picture kernel works out (eruptions, for one) has to be handed to the kernel the card reads before those flows' tags show. So is a tag after a reload: it comes back when the world is worked out again.
- A chain sees another chain's tag in id order, within one start. A chain started by a shipped feature's tag needs that feature worked out first.
- The feature groups and the blocks in the feature flows.

## Traps
- `tags_in` takes a date, so base-time's `campaign.record` names it (TP4's ledger only shrinks).
- The form's units come from `flowDoc(...).dims`, the packs' own declarations: a flow that has not run has no values to read them from.

## Checks
- `time.json` moves in its `manifest` line alone: base-time names one more op. The core golden did not move; two new files in `tests/golden/reach/G` name the two blocks.
- `crates/sse-kernel/src/flow_tags_tests.rs`, `a_tag_block_holds_above_its_limit...` in `sse-logic`, `packages/ui-contract/test/tags.test.ts`, `tests/ui/flow-tags.e2e.mjs`.
