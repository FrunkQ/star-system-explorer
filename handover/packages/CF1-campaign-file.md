# CF1: the campaign file holds the whole campaign

Owner: thread "Fix lost writes in saves and shared play" (now the campaign file's one owner). Launch review
`sse4/audits/what-locks-in-at-launch-2026-12-07.md` section 3.6 and questions 5 and 7; Alex, 7 Dec 2026: "yes to your
recs". No V4 backward compatibility is owed; /1 files are still read because it costs nothing.

## The file, `sse.campaign-save/2`

Gzipped JSON (`.json.gz`), as since WD3. New or changed:

- `campaign: {id, universe?, seed?}`: a random id (`c-<uuid>`, `campaign-id.ts`) made when a campaign starts, never
  changed by a re-save; opening a file keeps its id. "Give builds and campaigns an identity" fills `universe` and `seed`
  and `made_by: {app, build, epoch}` (names agreed; the build id and epoch are theirs to define).
- `seats`: the seat plan (`sse.seats/0`), without the live switches and per-seat sends. Restored on reopen through
  `Share.restorePlan` (grants are already in the chronicle). Role ids are now `<slug>-<6 hex>` (`seats.ts mintSeatId`),
  the role's own audience the same id. The Explorers store strips `seats` on publish.
- `stack.added`: a downloaded file carries every free pack whole (question 5); a pack marked paid (an Explorers plan
  entry whose `price` is not "free") stays a `sse.pack.kept/1` stub with `paid: true`. The browser's own copy keeps
  stubs. Stubs move to the settings door thread's one fingerprint (`id@version#<hex>`) once the kernel exposes it.
- `assets: {format: "sse.assets/1", items: [...]}`: the campaign's photographs, the local map's picture, and (from the
  V3 importer) uploaded art and models, each with kind, subject, credit, licence, source_url, captured_in_app, ref,
  place, and its bytes inline as base64 with their SHA-256. Only in a downloaded file; the browser keeps them in its one
  asset store (`ui-contract/src/assets.ts`, IndexedDB `sse-media`) tagged with the campaign id. A damaged item is
  refused by fingerprint, never kept wrong.
- `workspace.made`: only this campaign's lenses, styles, symbologies, recipes, screens and ship designs, kept under
  `sse4.made.<campaign id>.<kind>` (before, everything made on the device went into every campaign's file). Starting
  fresh forgets the old campaign's.
- `workspace.credits` (`credits.ts`): whose work is in the campaign (content and systems' authors), with lineage.
- `workspace.unread`: bookmarks, layouts or a playbook this app cannot read are carried forward untouched and said, not
  dropped and lost at the next autosave.
- A file with a higher version than this app reads is refused in words ("saved by a newer SSE4 ... reload").

## Also fixed

- The set-aside campaign's "Download it" (Your data and the recovery note) writes a rescue file with its events, packs
  and pictures put back from this browser, and names anything no longer here (before: stubs pointing into this browser,
  none of the campaign).
- Photographs are campaign assets (`renderer/src/media.ts` sits on the asset store); the local map's picture is an
  asset with its placement as `place` (it was a data URL in a device setting, lost on another device and refused when
  too big for local storage).

## Gates

- `tests/ui/campaign-file.e2e.mjs` (seen red on the build before: no campaign id): id, role, photograph, made lens and
  free pack in the downloaded file; another browser opens it with all of them; another campaign's lens kept out; the
  rescue file carries events, packs and the photograph.
- `tests/ui/saves.e2e.mjs`: free pack whole in the file and opens in a browser that never had it; a kept save missing
  its pack says which to add.
- `packages/ui-contract/test/campaign.test.ts`: newer refused in words, /1 still read, id, seats and pictures checked;
  credits counted, never silently dropped. `seats.test.ts`: minted ids.

## Size (Chromium, built shell, 7 Dec 2026)

A downloaded file of the shipped campaign fresh: 4.2 KB gzipped (17 KB of JSON, nearly all events). With the sample V3
system added: 8.3 KB. A photograph adds about 0.3 MB (PNG as taken). A free pack is carried whole: the test paper pack
adds about 1.5 KB; Sol today would add about 0.54 MB. The browser's own copy carries no picture or pack bytes.

## CF1b: GM notes by choice (8 Dec 2026)

Alex, 8 Dec 2026 ("Yes to all recs", via the V3 importer thread): a published or downloaded campaign may carry its GM
notes by an explicit choice; players still never see them. The Campaign dialog's "Include GM notes" tick (off unless
ticked, chosen per download) marks the downloaded file top-level `record_public: true`. Every downloaded file still holds
`export.record` and `record_head` (it is the GM's own copy); Explorers keeps them on publish only when the mark is there
(agreed with "Fix the store's pack ownership gaps"). Backups and the browser's kept copy never carry the mark. The shared
table is unchanged: `publicExport` still strips the record. Gate: `tests/ui/campaign-file.e2e.mjs` (red with the mark
removed, green with it).
