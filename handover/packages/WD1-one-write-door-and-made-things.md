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
