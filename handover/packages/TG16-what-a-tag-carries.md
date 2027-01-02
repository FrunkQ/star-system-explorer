# TG16 What a tag carries: colour and image

Thread "Give tags colours, flags and more". Alex, 1 Jan 2027 11:32 UTC: "political control" is a tag category, white by default, and "earth political control looks blue, Mars red"; "generalise the system": attach things to a category or a tag, "colour is a default... but what about a flag? a style of architecture", and "image alongside colour as a default they can use if they want to add flags or company symbols". Mock-up: project files `sse4/mockups/2027-01-01-tag-colours-and-flags/`. This is the plain first part. Building styles, and chains that change what a tag carries, wait until he has seen it.

## What changed
- Kernel (`tags.rs`): a tag and a group each have a `colour` and an open map `carries` (kind to text). A tag's own wins, else its group's (`TagSet::look_of`). One kind is known today, `image`: `asset:<id>` (kept once in the campaign's file, however many tags wear it), `builtin:<id>` (ships with the app), or in a pack a small data URI of its own. A new kind needs no kernel change.
- `edit_tag` takes `carries`, and may dress a pack's tag (its words stay the pack's). `edit_tag_group` dresses any group. An empty text goes back to what is under it. What the GM gives a group or a pack's tag is kept apart from its declaration (`campaign.tag_look.**`), so a pack brought up to date keeps the GM's colours.
- Players (`copy.rs`): a tag they know goes to them wearing what it carries, with no word of its group. `audience_copy` names the pictures those tags carry and no others; the GM's machine sends each screen each picture once (`p2p.ts`, message `pictures`).
- Importer: V3's tag categories arrive as groups with their colours. A V3 save holds only the categories its GM changed, so the shipped ones come from a table (`v3-tags.json`, `shipped_categories`). Only a category that a kept tag belongs to is made.
- Screens: one helper set in `packages/ui-contract/src/tags.ts` (`tagColour`, `tagImage`, `carried` for any kind), one mark (`TagMark.svelte`: the picture, else a dot) and one editor (`TagLook.svelte`: colour, image, back to the group's) used by the card and Your tags. The slip on a card lists what else carries the tag. Your tags stands each group over its tags. Lit on the map, a flag sits above each mark whose tag has one.
- Fixed on the way: a player's card kept the words a tag had when the screen opened. `ScreenRuntime` now reads the words and looks as they are, so a tag renamed or recoloured changes there too.
- Mutes (Alex, 1 Jan 2027 13:20 UTC: "have each tag category able to mute names/colours/symbollogy", "just so they create cleaner views"): a category turns its names, colours and images off one by one, from the lit map's key or Your tags (`TagShow.svelte`). It holds for the map and for players' cards; the GM's card, Your tags and the key always say everything. Kept as one more kind a category carries, `mute` ("names colours images", or "none" over a pack's), so the kernel did not change. Lit marks now have the tag's name beside them as well as its picture.
- Groups turned off (Alex, 1 Jan 2027 13:46 UTC: "part of world config is unticking the tag categories you are not interested in... never appear anywhere... if they are used to fire a physics flow they still should"): a tick list in the Campaign dialog and in Your tags (`TagGroups.svelte`), kept as the kind `off`. Every screen reads tags through one filter (`shownTags`, applied in `feed.svelte.ts`), with the whole read kept beside it (`whole`). A player's card leaves such a tag out. The kernel does not look at `off`, and `world_chains_tests.rs` proves that a flow still starts on a tag out of sight. A console that keeps filling from a tag shows nothing of it while its group is off. A shared pack never carries `off`.

## Settled here
- A mute is a look, never a secret: a player who knows a tag with its name muted still has the name on their machine. Who knows a tag is set on the card.
- A player's tag with nothing left to show (no name, no image, no colour) is left off the card.
- A group's colour is now the colour of its tags. Before, it marked the group only and its tags took palette colours; no pack we ship colours a group, so nothing changed colour.
- A tag typed into a group that has a colour stores none, so it follows the group. Tags made before the group was coloured keep the colour they were made with until "Use the group's colour".
- Shipped physics reads none of this.

## Traps
- A picture from a pack or the room goes into a page, so only a small PNG, JPEG or WebP is drawn (`isPicture`): never SVG, never an address on the web.
- White on paper and black at night are given a line of ink (LitKey `faint`, TagMark's edge).
- Flags on the map are a layer over the picture that follows the marks each frame, found by the same `data-address`, `data-ship` and `data-system` as the glow. 200 at most.

## Golden
- `tests/golden/areas/tags.jsonl`: eight new lines for the new op and fields, no old line moved. The core golden is unchanged.

## Checks
- `tags_tests.rs`, `copy_tests.rs` (a secret tag's name, group and picture never leave), `adopt_v3_record_tests.rs`, the importer's tests, `tags.test.ts`, `p2p.test.ts` (the picture goes once the tag is known, once), `tests/ui/tags.e2e.mjs`.

## Not done
- A screen with full control (the GM's own second screen) has the colours and the built-in images, not the GM's own pictures. A sealed seat has words only.
- Building styles and other kinds have no editor yet; chains cannot read or change what a tag carries.
