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
| Listing pictures (Alex 9 Dec 13:15, 16:00 to 16:04) | built: one picture system. Real and Vector = postcards the maker frames and takes (sent with `look`); Diagram = Explorers' pixel card drawn by the store from `holds` and a campaign `sketch`; screens night, amber, mono, green applied by the store (`screen` per picture, `listing.screen` for the card). Maker adds pictures (kept as campaign art), picks which go and the cover, or the store card. Limits WebP or JPEG, 512 KB, 1200 by 1600, 13. Changing pictures after release is PS5. Holds persist once Alex runs Explorers migration 0050 | `packages/ui-contract/src/push-pictures.ts`, `packages/shell/src/publish/pictures.ts`, commands `publish_postcard`, `publish_add_pictures`, `publish_set` fields picture, unpicture, cover, screen |

## Paused (9 Dec 2026, token trim; resumes in a fresh thread when Alex or the coordinator restarts it)

Left to do, in order:
1. PS5 updates: difference against the served version, proposed next version, listing edit, picture changes after release (`POST /api/v4/listing/<slug>/pictures`), withdraw.
2. PS6: write `built_on` on paste and on V3 import.
3. A homed thing that only comes along should be named as a need, not copied.
4. Picture `for` from a Shipyard postcard's `design:<id>` pose (Yard PR 1133 makes them).
5. Staged test push to live Explorers: script on Alex's PC (`%TEMP%\sse-push-check\push-check.mjs`, copy in project files `sse4/push/push-check.mjs`, pack id pushcheck.round-trip, staged only). Waits on Alex typing his go-ahead in the thread; never release, never from a cloud session.
6. Alex to run Explorers migration 0050 (holds and screens persist only after it).

## Known gaps

- Keys without `refers_to` rows (postcard_sets, tours, programs, lenses, views, places...) go only as a whole pack until someone verifies their id fields and adds a row.
- A campaign push sends the campaign file only; a user's own unpublished pack inside it is not yet sent beside it as a second file (Expanse plan option b).
- Figures as published are filled only for stated designs; built designs need `ship_sums` at push time.
