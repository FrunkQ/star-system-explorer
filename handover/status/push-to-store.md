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
| PS3 keep in a pack (SP7 narrowed) | part: a first push renames `local.`, `campaign.` and bare ids under the maker's name and answers the old-to-new list; recording the home on each kept thing and keeping the list in the campaign is next | |
| PS4 the sheet, Connect, Save the file, stage and release (replaces SP8) | built: `packages/shell/src/publish/` (sheet and state), `packages/ui-contract/src/push.ts` (device pairing, `/api/v4/push`, release), seven screen commands `publish`, `publish_set`, `publish_connect`, `publish_save_file`, `publish_send`, `publish_release`, `publish_close`. Round trip on a test account waits on migration 0048 | |
| PS5 updates | not started (difference in words, proposed version, card state, listing edit, withdraw, ask for removal; store routes exist, point 17 of the API file) | |
| PS6 `built_on` on every copy path and licences carried forward | part: the licence list, `allowedLicences` (share-alike stays share-alike, non-commercial stays so, a copy of closed work refused), `builtOnFor`; the sheet offers only allowed licences. Writing `built_on` from the Shipyard copy, paste and V3 import is next | |
| PS7 the door on each kind | part: Campaign dialog button; every kind reachable by the `publish` command with a pick. Menu entries on the Shipyard (replaces YD8), Packs screen, block edits, roles, walks, postcards next | |

## Known gaps

- Keys without `refers_to` rows (postcard_sets, tours, programs, lenses, views, places...) go only as a whole pack until someone verifies their id fields and adds a row.
- A campaign push sends the campaign file only; a user's own unpublished pack inside it is not yet sent beside it as a second file (Expanse plan option b).
- Figures as published are filled only for stated designs; built designs need `ship_sums` at push time.
