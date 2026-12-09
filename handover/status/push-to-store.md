# Status: push to the store (track PS)

Owner thread: "Build the push to the store" (Opus, from 9 Dec 2026), app packages PS1 to PS7. Explorers half (PH1 to PH5): thread "Fix the store's pack ownership gaps" (starsystemx-creator-hub PR 23, 0.77.0; live after Alex runs migration 0048). Design: `design/SSE4-push-to-store-design.md`, **ACCEPTED by Alex 9 Dec 2026 12:01 UTC** ("yes to all then"), section 3.1 on physics chains included. Store API shapes agreed in project file `sse4/push/store-push-api.md`.

Only the owner thread edits this file.

## What it is, in one line

Everything pushed is a pack or a campaign file. One sheet, Publish to Explorers, from any pick; one walker decides what travels (named, comes along, stays); one goes list decides what of a campaign may leave; one licence list and a `built_on` credit list that only grows. Every step is a screen command, so a person, a test, Orac or a walk publishes the same way.

## Where it stands (9 Dec 2026)

| Package | State | Where |
|---|---|---|
| PS1 goes list and the marked-string test | built: `crates/sse-pack/push-goes.json` (campaign paths goes/asks/stays, three ticks, pack fields, the licence list); `packages/ui-contract/src/push-goes.ts` builds a campaign or pack from it (allow list: unknown stays, a path with named children is a container). Test seen red twice (undo set to goes; workspace children removed) | `tests/ui/push-goes.test.ts`, `crates/sse-pack/src/push_tests.rs` |
| PS2 "refers to" rows and the one walker | built: `refers_to` on key rows of `pack-contents.json` (designs, examples, palette, tags so far; absent = whole pack only), `sse_pack::push::{plan, make_pack}`, kernel `plan_push` (reads; looks in the stack's built-in packs and their floor packs, the packs given with places, and the campaign's designs from the record). `about.built_on` and `about.figures` are typed on `About`, in the fingerprint | `crates/sse-pack/src/push.rs`, `crates/sse-kernel/src/ops/push.rs`, area golden `tests/golden/areas/push.jsonl` |
| PS3 keep in a pack (SP7 narrowed) | built: a first push renames `local.`, `campaign.` and bare ids under the maker's name and answers the old-to-new list; after a release the campaign keeps `workspace.homes` (thing, pack, version, id it went out as; `PushHome`), and a later pick whose things share a home opens on that pack at the next minor version ("As its own pack instead" one press away). `workspace.homes` is not on the goes list, so it stays home. Not yet: a thing with a home that only comes along is still copied, not named as a need | `packages/ui-contract/src/push.ts` (`homeOfPick`, `homesAfter`, `nextVersion`), `tests/ui/push.test.ts` |
| PS4 the sheet, Connect, Save the file, stage and release (replaces SP8) | built (PR 1119, merged 9 Dec): `packages/shell/src/publish/` (sheet and state), `packages/ui-contract/src/push.ts` (device pairing, `/api/v4/push`, release), screen commands `publish`, `publish_set`, `publish_connect`, `publish_save_file`, `publish_add_pictures`, `publish_send`, `publish_release`, `publish_close`. Migration 0048 is run (9 Dec 12:53); the cloud sessions cannot reach Explorers, so a live round trip runs from Alex's PC, staged only, with his word | |
| PS5 updates | not started (difference in words, proposed version, card state, listing edit, withdraw, ask for removal; store routes exist, point 17 of the API file) | |
| PS6 `built_on` on every copy path and licences carried forward | part: the licence list, `allowedLicences` (share-alike stays share-alike, non-commercial stays so, a copy of closed work refused), `builtOnFor`; the sheet offers only allowed licences. A design opened from someone else's pack ship and kept (`made.build.from`, `made.of`) credits that pack at push time (`copiedFrom`), narrowing the licences. Paste and V3 import still to write it | `copiedFrom` in `push.ts` |
| PS7 the door on each kind | part: Campaign dialog; Shipyard ("Publish <design> to Explorers", "Publish all your designs"; replaces YD8); Packs screen ("Publish to Explorers" on each pack that is not the app's own). Views reach it through `ViewContext.publish(pick)`, which runs the `publish` command. Block edits, roles, walks, postcards, looks next | `packages/views/ship-builder/src/BuilderScreen.svelte`, `packages/views/pack-stack/src/PackStack.svelte` |
| Listing pictures (Alex 9 Dec 13:15) | built: every push draws an auto cover, 1200 by 630: the view as the GM sees it for a campaign, the pack's built ships side by side from their parts ("mini ships"), or a line-drawn symbol per kind (physics, rules, looks, parts, tags, world, pack), with title, maker and contents along the foot. The maker adds pictures (kept as the campaign's art, so they travel with it), picks which go and which is the cover, or none (the store draws its card). Shrunk to the store's limits (WebP, 512 KB, 1200 by 1600, 13). Sent as `pictures` with `cover`, `auto`. Changing pictures after release (`/api/v4/listing/<slug>/pictures`) is PS5 | `packages/ui-contract/src/push-pictures.ts`, `packages/shell/src/publish/cover.ts`, command `publish_add_pictures`, `publish_set` fields picture, unpicture, cover |

## Known gaps

- The drawn cover is presentation only: the ship drawing is a flat side view of the build's pieces, not the 3D model; the view cover is whatever the main view shows when the sheet opens.

- Keys without `refers_to` rows (postcard_sets, tours, programs, lenses, views, places...) go only as a whole pack until someone verifies their id fields and adds a row.
- A campaign push sends the campaign file only; a user's own unpublished pack inside it is not yet sent beside it as a second file (Expanse plan option b).
- Figures as published are filled only for stated designs; built designs need `ship_sums` at push time.
