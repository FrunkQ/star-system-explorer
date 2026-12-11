# PC9: a saved postcard picture carries its postcard, and reopens its view when dropped back

Ask: Alex, 11 Dec 2026 00:39 UTC, "yes i like that" (thread "Mock up camera-style controls with shutter"), to: a saved
postcard PNG carries the full postcard record as a text block inside the file, and dropping that PNG back on the app
reopens the exact view. Links stay, because social and chat apps strip the block.

## What
- **`ui-contract/src/png-text.ts`**: pure bytes in, bytes out. `pngWithText(png, keyword, text)` puts one uncompressed
  iTXt chunk (UTF-8) just before IEND, replacing any chunk already kept under that keyword; `pngText(png, keyword)`
  reads iTXt (uncompressed) or tEXt; `isPng`. No canvas or browser needed, CRC32 written here.
- **`postcard.ts`**: `POSTCARD_PNG_KEY = "sse.postcard"`. `postcardPng(png, card)` keeps the envelope's JSON (the same
  `sse.postcard/1` record a file, paste or link carries) without the stamp (the picture is its own) or a message (that
  belongs to a sending). `postcardOfPng(bytes)` gives back the checked read, or null for a picture that carries none.
  A record is about 3 KB for an address card; a packed clip card is bigger with its origin facts.
- **The Open door** (`open-file.ts`): a PNG carrying a postcard sniffs as `v4-postcard` with `doc` the checked card; any
  other PNG is named "a picture, but not one saved from an SSE4 postcard".
- **Save picture** on a card (`Card.svelte`): the PNG is as drawn now (a card seen under another lens saves that look,
  and its record carries that view). A campaign postcard (world `here`) is packed as Send packs it, so the picture
  reopens anywhere; when it cannot be packed it keeps the `here` record, which reopens in its own campaign.
- **Dropping it back** (`App.svelte` `reopenPostcard`): no dialog (a postcard changes nothing). One from this campaign
  (world `here`, or a clip whose origin is this session's universe) goes straight to the view through the `go`
  command: place, camera, zoom, lens and date. Anything else, or one whose place cannot be reached, opens on the wall
  as a visit, drawn live from the same record. Choosing the file through the Open dialog does the same after its button.

## Only the postcard (Alex 11 Dec 2026 00:47, cmsg_01GfHXPYo5jriztTyorb19BH97LKWVvNNhaR9zvbw72jCW)
"There's no such thing as a bookmark of a location. There's no such thing as a picture of a location. Everything is
just a postcard." Folded in this package, everything a person sees:
- The tool beside Undo is "Keep a postcard" (B), with a card icon; its list opens with "+ Postcard of where I am".
- Every kept view is on the postcard wall; one with no camera, or on a screen that draws no picture yet, says why on its card.
- The Playbook ("A postcard"), the Switchboard's Keep, the preset monitor, the layout editor, Help, the command
  table's words and the refusal lines say postcard. The campaign summary counts them all as postcards.
- Alex 00:58: "camera controls should be everywhere as they are the means to bookmark". The camera bar's shutter (its
  own mock-up thread) becomes the way to keep a postcard on every screen; "+ Postcard of where I am" is the same act.
Left for the next package: the code still calls the record `Bookmark` (`bookmark.ts`, `sse.bookmark/2`,
`workspace.bookmarks`, `data-bookmark-*` test hooks). Rename it to the postcard as one record, no V4 compatibility.

## Checks
- `ui:test`: `packages/ui-contract/test/postcard-png.test.ts` (own file). PNGs are built by hand with node's zlib, every
  chunk's CRC checked with node's own `crc32`, the image data unchanged, a re-save replaces rather than doubles, tEXt
  reads, broken files and bad keywords are refused, the card round-trips with its exact pose, stamp and message stay
  out, under 4 KB for an address card, and the Open door names a postcard picture and a plain one. Seen red: a wrong
  CRC fails the chunk test. Pillow 13 reads the written chunk as `{'sse.postcard': ...}` (checked by hand, not in CI).
- The `postcards` e2e: Save picture downloads a PNG whose chunk holds the packed card and the exact pose; the globe is
  turned away and the PNG dropped on the page, and the globe returns to the kept camera with no dialog; dropped on a
  fresh browser it opens as a visit and draws.

## Not done
- The shutter (FC4 `take_postcard`) keeps a card on the wall; it does not download a PNG itself. Saving a PNG stays on
  the card ("Save picture"), the one picture door.
- A pasted image (clipboard) is not read; only a dropped or opened file.
- Social apps strip the chunk; the link (address cards) and the `.ssepostcard.json` file stay for sending.
