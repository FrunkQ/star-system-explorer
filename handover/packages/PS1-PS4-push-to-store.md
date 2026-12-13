# PS1, PS2, PS4 (and parts of PS3, PS6, PS7): push to the store, first build

9 Dec 2026, thread "Build the push to the store". Design `design/SSE4-push-to-store-design.md` (accepted by Alex 9 Dec 12:01 UTC).

## What landed

- `crates/sse-pack/push-goes.json`: the goes list. The Explorers store copies this file whole.
- `keys[].refers_to` in `crates/sse-pack/pack-contents.json` (shape agreed with the settings door thread 9 Dec): `{in?, at, to[]}`; paths with `[]`, `{}`, `*`.
- `sse_pack::push`: `plan` (places App, Store, Mine, File; missing things stay) and `make_pack` (one `sse.pack/2`, requires from needs, rename on first push, pins to folded packs repointed, refuses device names and whole-only picks, checks the result loads).
- `About.built_on`, `About.figures` (typed, skipped when empty, so no existing hash moves; a test shows each changes the fingerprint).
- Kernel op `plan_push` (light, reads). Reach ledger: `quiet plan_push` (reads pack contents and recorded designs by id, never a physics number).
- App: `push-goes.ts`, `push.ts`, session `planPush`, `publish/Publish.svelte` and `publish.svelte.ts`, seven screen commands, Campaign dialog door.

## Goldens

New area golden `tests/golden/areas/push.jsonl` (new area `push`, request file `tests/contract/areas/push.json`). No core line moves: the new `About` fields are left out when empty and the op lists are masked.

## Seen red

- Goes list: with `workspace.undo` set to goes, "undo leaked" fails both tick tests; with the `workspace.*` children removed, all three campaign tests fail.
- Walker: with the rewrite step removed from `make_pack`, `the_pack_made_renames_drafts_under_the_makers_name_and_loads` fails.

## Agreed with other threads

- Explorers ("Fix the store's pack ownership gaps"): `sse4/push/store-push-api.md` points 1 to 17 (attest, files[0] is the pick, released links, per-maker campaign listings, device pairing CORS).
- Settings door: the `refers_to` row and the two `about` fields.
