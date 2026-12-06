# SF1: the small faults batch (6 Dec 2026)

Thread "Fix the small faults batch", from the architecture review's second pass (project file
`sse4/audits/duplicated-systems-second-pass-2026-12-06.md`, section 4). Alex's mandate (6 Dec 15:17 and 15:39 UTC):
fix the core rather than work round it; "Save space... Pack things up for the kernel to load".

## What changed

1. **Base-sol compiled in twice.** `sse-hazard` and `sse-kernel/src/frame.rs` read `packs/base-sol/pack.json` through
   `sse_builtin::text` instead of their own `include_str!` (about 190 KB out of the kernel). The BP1 gate
   (`sse-builtin/src/tests.rs`) stopped reading a file at its first `#[cfg(test)]`, so it passed with both copies in;
   it now cuts out only the `#[cfg(test)]` items (to their `;` or matching `}`, skipping strings, raw strings,
   characters and comments). Seen red with the two includes put back.
2. **Stored keys.** Ten keys lived outside the `sse4.` prefix, so "Clear everything" left them: recipes, galaxy edits,
   broker name, postcard stamps, air clip, story off, Explore section, star gallery size, light-to, world use, and the
   read-only `tone` and `class-pictures.live`. All now start `sse4.` (no V4 back-compatibility). One test,
   `tests/ui/stored-keys.test.ts`, reads every source file and resolves the key of every local-storage call; a key
   outside the prefix, or one it cannot work out and is not listed with a reason, fails. Seen red on all of them.
   User-made things (lenses, styles, symbologies, recipes, composed screens) move to one store under
   `sse4.made.` in the thread "Fix lost writes in saves and shared play", and Reset settings keeps that prefix.
3. **Autosave.** Fixed by the same cause in PR 1015 ("Fix lost writes in saves and shared play"), which merged
   first: the save and the autosave watch read one list (`workspaceNow` in `App.svelte`), so party, unit choices,
   overlay anchors and quieted warnings start an autosave. This package's own copy (`workspaceKept`) was dropped in
   the merge in favour of that one.
4. **One `deep_envelope`.** `sse_surface::deep_envelope(share, mass, density)`: the envelope's mass share decides when
   known (formation's `atmosphere.h2_envelope_fraction`, over 0.001), else the bulk-density test for recorded worlds.
   Grown worlds and recorded worlds use the same function; no golden moved.
5. **Every engine golden runs in the browser.** Twelve golden files were only ever compared natively (activity,
   light, light-bodies, nebulae, star-classes, survey, traveller-codes and five weather files) and `gravity` was run but
   not compared. Each golden's builder moved from test code into its crate's `scenario` module (the native test calls
   it); `sse-wasm` runs all 51, answering each scenario's own JSON text in its own field order. Two need files that are
   not built in (the Traveller pack, the aerosol fixture): `engine_inputs()` names them and the caller hands them over
   (`engines_run(inputs)`, `engine_run(name, inputs)`), so nothing extra ships to players. One list: `sse-wasm`'s test
   holds its scenario names equal to the files in `tests/golden/`, and `run-node.mjs` and the harness page compare
   every file there, so a new golden the browser does not run fails. The bench chunks list the new scenarios.
   **Golden change, on purpose (area files only):** once shipped, the light and survey scenarios' fixture numbers
   fall under the closed MP22 rule (no typed constant outside the sheet), so they read the sheet (`sse_core::sheet`)
   instead of their own rounded copies (the Sun's mass 1.98841e30 kg against the sheet's 1.98841e30 to more places,
   the parsec, the Earth's mass). `light.json` and `survey.json` move in their last digits; nothing else does.
6. **Dead caches.** `TileCache` and `DerivedCache` are deleted by the thread "Build the one kept-results store";
   left out of this batch.
7. **The ring Profile is mounted** (RB3b, first step): a ringed world's Body screen shows its ring edge to edge from
   the kernel's `ring_structure` (the ask True draws from), GM seat only, read-only. Keeping a shape needs RB1 (a ring's
   zones as authored fields the kernel reads).

## Not in this batch

- Galaxy history edits as chronicle events: a second PR, after the op table ("Build one op table at the kernel door")
  and the write intent ("Fix lost writes in saves and shared play") land, since both reshape where it goes.
- RB1, and with it writing the ring Profile.
