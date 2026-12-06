# WD1: one door for shared writes, big room messages in parts, made things saved with the campaign

Thread "Fix lost writes in saves and shared play" (6 Dec 2026), from the architecture review's second pass
(project files `sse4/audits/duplicated-systems-second-pass-2026-12-06.md`, items 14 and 15 and section 3.5).

## Proved by running first (on main e1517770)

- Unlogged writes: on Kestrel with a V3 Sol adopted, `setHome` and `commitLookAhead` moved the GM's state hash
  without a log entry. The player in the room stayed on the old hash; at the next logged change (a `set_value`) it went
  resync, then reload ("Replaying the game master's event 2 gave a different state"), and a player joining after that
  was told to reload too.
- The room: Sol today bundled is 5,417,660 characters. Stacked by the GM, the live `stack_packs` event (5,417,902) and
  the opening manifest (5,563,614) both went into the real `SignalRoom`; the player received neither and the GM was told
  nothing (`MAX_BYTES` is 4 MiB; the room returned in silence).
- Saves (Chromium, built shell): a lens, a kept style, a symbology, a picture recipe and a composed screen kept on the
  device were all missing from the autosaved campaign.

## What changed

- `packages/ui-contract/src/writes.ts` names every kernel write once: shared (travels only as the `write` intent, which
  replaces the old `record` intent), local (what-if branches, jobs, held flights) and opening (load_stack,
  open_universe, import_chronicle). `Session#call` refuses a shared write that does not come through the intent path
  (`not_logged`). `set_home`, `set_star_slot`, `promote_star`, `look_ahead`, `commit_look_ahead` and applied
  `import_sector` / `roll_profile` now go through it. `look_ahead` is logged where it is opened so keeping it replays
  exactly (a look-ahead's branch id depends on where it forked); players' kernels redo the ageing run. A kept campaign
  imported after sharing starts a new run and sends every player the new manifest (`Session[REOPENED]`).
- The relay (`relayHub`) sends any message over 256 K characters in parts (at most about 512 K on the wire each, keeping
  `to`), joined again on arrival (`partJoiner`); parts that go missing make the player ask again. The room refuses an
  oversized or binary message back to its sender (`{t: "refused"}`), which the Switchboard shows.
- `packages/ui-contract/src/made.ts`: one store for what users make outside the kernel (lenses, styles, symbologies,
  recipes, composed screens), under `sse4.made.<kind>`. Saved in `workspace.made`; reopening merges the campaign's copies
  (same id: the campaign's wins). Reset settings keeps them, Clear everything clears them. The autosave now watches the
  whole saved workspace (party, unit choices, overlay anchors and "could quiet" were saved but not watched).

## Gates (each seen red with its fix removed)

- `tests/ui/writes.test.ts`: GM `setHome` and a kept look-ahead, then a logged edit; the room player and a late joiner
  are live at sequence 5 on the GM's state hash; and no shared write op appears as a raw request in session.ts.
- `tests/ui/room-parts.test.ts`: Sol today through the real `SignalRoom` and `relayHub` over stand-in sockets; both
  players in step by state hash; no message to the room longer than one part; the room's refusal reaches the sender.
- `tests/ui/made.e2e.mjs`: made things are in the save, and come back from it with the device's copies removed.

## Left for later

- The op table (thread "Build one op table at the kernel door") replaces the hand list `READ_ONLY_OPS`; `writes.ts`
  then takes its read/write flag and a test checks every write op is named.
- Galaxy history edits become a kernel write op (thread "Fix the small faults batch"), then join `SHARED_WRITE_OPS`.
- Save size (binary events, Sol by reference, no stored sample): the second package of this thread.

# WD2: a save's events packed as bytes

Measured in Chromium (built shell, 6 Dec 2026) before: a fresh visit kept 25,472 characters (40 events of the shipped
sample, 99% of the save); after entering Sol, 127,722 characters (104 events), about 255 KB of the browser's local
storage, which holds five million characters for the whole site. Each event was the kernel's JSON: id in hex, kind, and
its CBOR body in hex.

- `packages/ui-contract/src/chronicle-pack.ts` packs an export's event lists into one run of frames (32-byte id, body
  length, body) written once as base64; the kind is dropped (the body holds it; the kernel does not read it on import).
  `Session.exportChronicle` hands out the packed form and `importChronicle` takes either, so the save, the downloaded
  file and the opening handover to players all carry it, with no change to the kernel's own format or the goldens.
- The browser's kept copy (`campaign-store.ts`) keeps the bytes themselves in IndexedDB by SHA-256, named in the save by
  a `sse.events.kept/1` stub, as big packs already were; Your data counts them.

After: a fresh visit keeps 3.9 KB in local storage plus 11.2 KB in IndexedDB; after Sol, 4.0 KB plus 61.2 KB (was about
255 KB, all in local storage). Gate: `packages/ui-contract/test/chronicle-pack.test.ts` (exact round trip, the same
state hash from a fresh kernel, packed text at most 70% of the hex form, damaged packing refused).

Left for the kernel (proposed to "Build the one collapse engine"): a catalogue sheet entered (Sol, the starters) and
the shipped sample are the larger part of what is left (64 events, about 50 KB of the 61 KB, for Sol alone) and could be
kept as one reference to a built-in sheet and its fingerprint.

# WD3: packs named, never copied in; files and big room messages zipped

Alex, 6 Dec 2026 ("Yes to all", to the coordinator's catch-up item 5): saves as packed binary in IndexedDB, installed
packs referred to by name and never copied in; packs and saves travel zipped.

- `campaign-store.ts`: every pack added to the campaign is installed once in IndexedDB (`sse-packs`, by the SHA-256 of
  its text) and every save names it with a `sse.pack.kept/1` stub (id, version, fingerprint, and the Explorers link it
  came from, when it came from one). Before, only packs over 256 K were kept apart, and the downloaded file copied every
  pack in full (Sol today: 5.4 million characters). The downloaded file now carries stubs too (`fileSave`).
- Opening a file: `fullSave(save, fetch)` puts each pack back from this browser, else fetches it from its Explorers link
  and checks the fingerprint, else refuses with "it uses the pack X v, which is not in this browser: add that pack
  first". Nothing is replaced on a refusal. Without IndexedDB a pack stays in the save in full, as before.
- `packages/ui-contract/src/zip.ts`: gzip through the browser's own CompressionStream. Save campaign downloads
  `sse-campaign-<title>-<date>.json.gz`; the one Open door unzips any gzipped file first (a V3 .sse.zip starts PK, a gzip
  file 1f 8b, so they cannot be confused).
- `p2p.ts` `wireOut`: a room message over 64 K characters goes gzipped, as marked parts of its base64, in order on one
  chain each way. The opening handover with Sol today stacked: 5.4 million characters zip to 0.54 MB (0.72 million as
  base64), three parts instead of twenty-two.

Gates (seen red with zipping turned off): `tests/ui/room-parts.test.ts` (the late joiner's handover is under a quarter
of the manifest's length; a zipped round trip keeps `to`); `tests/ui/saves.e2e.mjs` (kept save and file name the pack,
file is gzip and reopens to the same state hash, a fresh browser context is told which pack to add first);
`tests/ui/campaign.e2e.mjs` reads the gzipped file.
