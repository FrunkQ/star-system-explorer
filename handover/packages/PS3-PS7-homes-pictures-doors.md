# PS3, PS6, PS7 and listing pictures (push to the store, second batch)

Thread "Build the push to the store", 9 Dec 2026. Design `handover/design/SSE4-push-to-store-design.md` (accepted). Store shapes agreed with "Fix the store's pack ownership gaps" (project file `sse4/push/store-push-api.md` and its picture note of 9 Dec 13:16).

## What changed

- **Listing pictures, one picture system** (Alex 9 Dec 13:15 "an image"; 16:00 to 16:04: real, vector and diagrammatic, "they can adjust the perspective before shooting... we really could just use the camera?", "diagram has pixel vibes in v3 - use it", green or orange screen filter to make it "in universe", "one system across everywhere?", "most of that is already in explorers"). Real and Vector pictures are postcards: "Take a postcard" (the one picture action) on the view as the maker framed it; each postcard is drawn by `drawStill` when chosen and sent with `look` (`lookOfView`: wireframe = vector, else real). Diagram is Explorers' own card (V3's pixel style), drawn by the store; the app feeds it with `holds` (counts by the store's thing names, `packHolds`, `campaignHolds`) and a campaign `sketch` (primary star, companions, bodies with orbit, at most 200). Screens (night, amber, mono, green) are the store's palettes: `screen` per picture, `listing.screen` for the card; the store applies them when drawn. The app draws no covers of its own. `ui-contract/src/push-pictures.ts` (limits, `picturesForPush`, holds, sketch); `shell/src/publish/pictures.ts` (fit and shrink to WebP or JPEG within 512 KB). The sheet's Pictures section lists the campaign's postcards and art, plus the store card; commands `publish_postcard`, `publish_add_pictures`; `publish_set` fields `picture`, `unpicture`, `cover`, `screen`. Added files are kept as the campaign's art (one picture store).
- **PS3 one home**: `PushHome`, `homesAfter` (after a release, the campaign's own things that went get their pack, version and new id), `homeOfPick`, `nextVersion`. Kept in `workspace.homes` (not on the goes list, so it stays home). The sheet opens a homed pick on its pack at the next minor version and says so; "As its own pack instead" is one press.
- **PS6 credit on copies**: `copiedFrom` reads `made.build.from` and `made.of` of the made pack's designs; a holder pack that is neither the app's nor the maker's is credited in `built_on`, which narrows the licences.
- **PS7 doors**: `ViewContext.publish(pick)` (the shell runs the `publish` command). Shipyard: "Publish <design> to Explorers", "Publish all your designs". Packs screen: "Publish to Explorers" on each pack that is not `sse.*` and not the opening stack.

## Checks

- `tests/ui/push-pictures.test.ts` (new), `tests/ui/push.test.ts` (homes, copies).
- `tests/ui/publish.e2e.mjs`: Take a postcard from the sheet, add a picture, set screens and cover; a send to a stand-in store (page route, never live) carries the postcard with its look, the photo with its screen, the card's screen, holds and the sketch; the Shipyard door opens the sheet on the kept design. Screens in project files `sse4/handover-screens/PS4-screens/`.
- No kernel change, no golden change, no goes-list change.
- Shipyard postcards (ship builder in the still instruments) belong to the Yard thread; the sheet lists them once they exist.

## Not done

- PS5 updates (difference, proposed version, listing edit, picture changes after release, withdraw).
- A homed thing that only comes along is still copied rather than named as a need.
- Paste and V3 import do not yet write `built_on`.
