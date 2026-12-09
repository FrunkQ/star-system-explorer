# PS3, PS6, PS7 and listing pictures (push to the store, second batch)

Thread "Build the push to the store", 9 Dec 2026. Design `handover/design/SSE4-push-to-store-design.md` (accepted). Store shapes agreed with "Fix the store's pack ownership gaps" (project file `sse4/push/store-push-api.md` and its picture note of 9 Dec 13:16).

## What changed

- **Listing pictures** (Alex 9 Dec 13:15: every pushed thing needs "an image"; "system image", "mini ships" or symbols; gallery; cover; slideshow). `ui-contract/src/push-pictures.ts`: cover style per pick (`view` for a campaign, `ships` when the pack has built designs, else a `symbol` by kind), the store's limits, `picturesForPush` (cover first and marked, drawn one `auto`, nothing over the limits, each left out said). `shell/src/publish/cover.ts`: draws the 1200 by 630 cover on a canvas (main view's port `still`, or the builds' pieces from `buildShape` as side views, or a line symbol), shrinks pictures to WebP within 512 KB. The sheet has a Pictures section; `publish_add_pictures` keeps added files as the campaign's art (one picture store) and chooses them; `publish_set` gains `picture`, `unpicture`, `cover`. `sendPush` sends `pictures`.
- **PS3 one home**: `PushHome`, `homesAfter` (after a release, the campaign's own things that went get their pack, version and new id), `homeOfPick`, `nextVersion`. Kept in `workspace.homes` (not on the goes list, so it stays home). The sheet opens a homed pick on its pack at the next minor version and says so; "As its own pack instead" is one press.
- **PS6 credit on copies**: `copiedFrom` reads `made.build.from` and `made.of` of the made pack's designs; a holder pack that is neither the app's nor the maker's is credited in `built_on`, which narrows the licences.
- **PS7 doors**: `ViewContext.publish(pick)` (the shell runs the `publish` command). Shipyard: "Publish <design> to Explorers", "Publish all your designs". Packs screen: "Publish to Explorers" on each pack that is not `sse.*` and not the opening stack.

## Checks

- `tests/ui/push-pictures.test.ts` (new), `tests/ui/push.test.ts` (homes, copies).
- `tests/ui/publish.e2e.mjs`: the drawn cover is 1200 by 630; an added picture is shrunk and chosen; a send to a stand-in store (page route, never live) carries the files and pictures, cover first and `auto`; the Shipyard door opens the sheet on the kept design with the ship cover. Screens in project files `sse4/handover-screens/PS4-screens/`.
- Kernel: `push_planned` gains `drawn`, the standard parts the made pack's designs use (from the walker's own sources), so the cover draws ships without a screen fetching a built-in pack file (the SD pack-fetch ledger only shrinks). Area golden `tests/golden/areas/push.jsonl` re-blessed for that one field; no core lines moved. No goes-list change.

## Not done

- PS5 updates (difference, proposed version, listing edit, picture changes after release, withdraw).
- A homed thing that only comes along is still copied rather than named as a need.
- Paste and V3 import do not yet write `built_on`.
