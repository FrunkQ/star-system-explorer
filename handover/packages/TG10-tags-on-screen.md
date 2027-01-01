# TG10 tags on the screens

Thread "Let users add and manage tags". Alex, 30 Dec 2026: Mr. Wagyu "has a good point on tags and how the user is meant to add an manage them. Look at SSE3 for ideas" (21:59 UTC); "Build it now" on the mock-up (23:50); as SSE3 did, the GM highlights a tag category, such as ownership, "and for the map to be seen with the tag color coding world's vessels or wherever it's used" (23:52), and resources the same way (23:53). Territory control on top of ownership tags is probably 4.1. Mock-up: project files `sse4/mockups/2026-12-30-tags/`. Design: `handover/design/SSE4-tags-design.md`.

## What changed
- Kernel: `tags_in` reads every tag on everything (what put it there, the facts a rule read, who knows it, what the GM holds off) with every tag and group declared; `edit_tag` names, colours, groups or takes off the list one of the campaign's own. The campaign keeps its own groups (`campaign.tag_group.**`). A declaration may say `why` in words (the hook packs already did). A tag the GM told to someone on one thing reaches them even where their view does not list the tag (`sse-observe` scene.rs).
- `packages/ui-contract/src/tags.ts`: everything the screens make of that one read. `ws.tags` holds it, kept current by `packages/shell/src/tags/feed.svelte.ts`; null for a player.
- Card (`packages/views/body-card/src/Tags.svelte`): on a world, a ship of the campaign's own and a megastructure. Solid outline: by hand. Dashed: a rule. The slip says why and who knows; take off, hold off, put back, find others, light up. Changes on Edit and Play only: on Explore a change is a try.
- Find: `#` offers the tags in use with counts, matches a tag's words or its group (`#Owner/`), and lists tagged ships.
- Lit map (`packages/shell/src/tags/LitKey.svelte`, commands `light_tags` and `find`): one tag or a whole group, each tag in its own colour with a key, on whatever is drawn with an address (worlds, ships, forms, systems on the map of systems; pins in 3D). It is a style sheet over the views' `data-address`, `data-ship`, `data-chart-form`, `data-form` and `data-system`, so a new view joins by saying which thing a mark is.
- Workshop screen "Your tags" (`packages/shell/src/tags/YourTags.svelte`): rename, colour, group, remove, light a group, automatic tags by a rule of the GM's own, save them all as a pack file. It raises the GM tools in `players-reach-ledger.json` by one (the mock-up Alex chose has this screen).
- Players read a tag by its words, not its id (`tagWords` in session.ts, `Players.svelte`).

## Settled here
- A tag's id is made once from its first name, in plain lower-case letters, and never changes; renaming changes the label. Words in another alphabet get the id `tag`, `tag-2`; the label keeps them.
- Tags nobody coloured take different colours within their group from one palette, so a lit group is readable at once. One named for a colour has it ("Red Syndicate"). A tag typed on a card keeps the colour it is made with, so a tag added later never recolours the map.
- Removing a tag clears it from every thing in one Undo, then marks it `gone`; Undo brings it back onto the things.
- An automatic tag is one record in the campaign's own pack (`campaign.yours`, `tag_rules`); its declaration is written from it (`own-tag-rules.ts`), so one Undo takes back both. A rule there may read facts, states, classes and a pack's tags, not a tag typed in this campaign: the kernel refuses a pack naming a tag no pack declares.

## Told to one role (TG10b)
- With roles at the table, the tag's slip has "Or by role": a press tells that role alone, or keeps it from them when everyone knows. It is the same word a fact has (`set_known` with field `tag.<id>`, kept as `observe.except.<role>.tag.<id>`), so the players' copy, Undo and "Known to" treat it alike. `tags_in` gives it as `told`.
- A word to one role beats what everyone knows, and leaves no marker for those kept from it. "Only you", "Everyone" and "As the pack says" take every such word back first.
- A role that does not know of the thing sees no tag on it; the slip says they will see it once they do.

## Traps
- An edit's field must be plain lower case (`intent.ts`): a tag id with a capital is refused at the door, not when it is made.
- `observe.tag_tier.*` in the fact table did not match a tag with a dot in it, so who knows a grouped tag could not be set. Now `**`.

- A pack's colour goes into a style sheet (LitKey), so `tagColour` takes a hex colour or nothing: a pack is somebody else's file.

- The map of systems names every system by its full address, the campaign's first one too. The key lights the mark there and not the name, or the glow smothers it.

## Checks
- `tests/ui/tags.e2e.mjs` (the whole of it on the real Solar System), `packages/ui-contract/test/tags.test.ts`, `tags_tests.rs`, and the contract area `tags`.

## Not done
- A pack's tag still names its group to a player who knows it; the campaign's own no longer do (TG16).
- A tag typed in a what-if goes to the what-if; the list reads the main line, so it shows once the what-if is kept.
