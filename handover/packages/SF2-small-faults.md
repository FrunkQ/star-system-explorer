# SF2: small faults, second batch (thread "Fix the small faults batch", 6 to 7 Dec 2026)

Follows SF1 (PR 1018). Faults from the architecture review (`sse4/audits/duplicated-systems-2026-12-06.md`) and
the known-red browser tests, each fixed at its cause.

1. **Galaxy history edits are one authored fact (G6).** The galaxy chart kept inked history in localStorage, so it
   was not saved with the universe, could not be undone, never reached players, and no other view of the galaxy read
   it. Now `galaxy.history_edits` (kernel `cosmos::GALAXY_EDITS`, UI `GALAXY_EDITS`) is an authored fact on a
   catalogued halo, written with `set_value` through the one edit/undo path (`commitEdit`). The kernel checks it in
   `edit_event` and `set_authored_batch` (`cosmos::check_inked`): a catalogued halo of this universe, and edits that
   halo can take; null or an empty list is the galaxy as grown. `cosmos::stored` reads the home halo and every
   galaxy's inks once (`Galaxies`); the chart, star origins, the star field, galaxy events and site exposure all read
   them. Edits in a `galaxy_chart` request still preview over the record. On Explore, in an open what-if, for a named
   reference galaxy or for a player, the chart previews and nothing keeps it (said under the ink form).
   Tests: `galaxy_ink_tests.rs` (a fact every read follows; a write the halo cannot take is refused, batch too);
   `galaxy.e2e.mjs` inks the home galaxy on the Edit desk and undoes it with Ctrl+Z.
2. **`galaxy` browser test (known red).** Kestrel's home (`u:kestrel/cell:1.2.2/halo:3`) is an unbarred spiral:
   v_max 223 km/s, stellar disc 3.2e10 M☉, R_d 3.96 kpc give the Efstathiou-Lake-Negroponte epsilon =
   v_max / sqrt(G M_d / R_d) = 1.20, above the 1.1 bar threshold. The test now reads the chart's morphology
   (`data-morphology`) and asserts "disc" and the lede "A spiral disc of", then the Milky-Way-like reference galaxy
   as "barred". A second fault behind it: on a phone `go("galaxy")` stopped at the new Local galaxy level; `nav.mjs`
   now waits for the place that is not `data-local-galaxy`. Moved into group 1's tests.
3. **`editing` browser test (known red).** "Stop suggesting" was hidden while the "Could be" recipe worked (about
   31 s for "locked"), so the test could not press it. It now shows at once; a stale recipe is dropped by a token.
   The 31 s recipe is reported to the speed work. Moved off the expected-failure list.
4. **Sky from here showed the day chart in True** (photoreal ladder shoot). "Stars behind" started off and the canvas
   was filled with the theme's ground and ink. The stars are now on from the start, read in the background through
   the one sky store, and the space between the lights is black in every theme. `window.e2e.mjs` measures black
   space (mean under 5) and the stars' gain over it (over 5, still night: about 0.3 and 13 on Kestrel), in place of
   the old drop from the cream ground (coordinator, 6 Dec: a changed expectation, not a loosened check).
5. **Two typed Sun constants on main** (`packages/renderer/src/ground-air.ts`, from GU1): the closed matter audit
   failed on main. `L_SUN_W` and the solar constant in `SUN_LM_PER_W` now read the sheet (`constant("L_sun")`,
   `constant("S_sun")`); same values.
