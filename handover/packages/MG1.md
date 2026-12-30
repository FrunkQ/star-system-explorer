# MG1: SSE3's megastructures, with physics chains and docks

Thread "Bring SSE3's megastructures into SSE4", 28 Dec 2026. Alex, 28 Dec: "we need allthe other megastructures before its a PR. they occupy a
space where they can chnage physics - so need linked into physics chains somehow - triggered and editable"; "space elevator has been built in
diagram and offers various docki ng points".

## Built

- **Twelve kinds** (`packs/base-ships/pack.json` `built_forms`): SSE3's eleven and a sunshade. SSE3's `death-star` is `battle-station` here.
- **The record** is a construct whose `construct.design` is `{form: {type, settings, runs?, dress?}}`. Only what was set is kept; every shape,
  figure and effect is worked out when asked (`crates/sse-nav/src/forms.rs`), so nothing derived goes stale. `dress` is left for hull generation.
- **Effects are flows of blocks** (`packs/base-physics/flows/built-*.json`, `formulas/built.json`): what a cable must hold, a floor's weight and
  light, light stopped and sent, a shell's heat, and what a ship let go does. The climate reads them through the one light door.
- **Started and stopped** by dates or by a condition (`runs`), as a chain's own start is.
- **"Make it this warm"** (`warm_to`): the mirror or shade that does it, or why none can. It never types a temperature.
- **Docks** (`crates/sse-nav/src/docks.rs`): each structure's named places. A ship mounted on one goes round with it and, let go, leaves with
  its speed. A dock is timed by the axes the chart draws its world by, so it stays over its longitude at any date. On screen: Hold at, on a
  ship's card (`DockRow.svelte`); docks in the voyage planner's list; marks on the 3D picture. On Edit a
  ship can be put straight at a structure round the star. The flat chart draws what goes round its star as a double ring.
- **SSE3 saves** (`crates/sse-import-v3/src/structures.rs`): each hangs from the star or world it was at, at its orbit's distance.

## Checks

`forms_tests.rs` (figures from outside the code, a row per kind: a setting, a block edit and a start each move it), the `megastructures`
contract area, `forms.test.ts`, `megastructures.e2e.mjs` (its True part is on the PC's list). Epoch note `2026-12-28-megastructures.md`.

## Mended after the merge (30 Dec 2026)

- **A ringworld stopped the engine.** The ring hides the whole Sun from worlds in its plane. With no light at all their upper air came out at 0 K and the
  gas escape sum divided by it. No air is now colder than the sky behind it (`sse_air::upper_air_k`); `worlds_in_the_dark_are_still_read` holds it.
- **A structure put in place is the game master's alone** until shown, like anything placed (Alex, 27 Dec); it had started known. Its card on Edit has
  the same eye as everything else.

## Several stars (30 Dec 2026)

- A structure round one star of several takes, sends and glows by that star's light alone, on every world that star lights, its own or another's.
- A shell also stands in the way of a star that is on its other side: one round a close pair dims both for the worlds beyond it.
- The figures told for each world are shares of all the light it gets. With one star nothing moves. `built_pairs_tests.rs` holds all of it.

## On players' screens

Built after PR 1498. A structure players have been told of is drawn on their flat chart and in their 3D picture; one they have not is nowhere.

- `built_forms` and `built_ground` take an `audience`. Anything it has not been shown is left out, its plan is what it was told, and it can try
  nothing (`forms_told`, `leave_untold`). The star from afar is given only when nothing was left out.
- A shown structure takes along what its picture is scaled by: the size, mass, turning and light of what it is built round (`BUILT_ROUND` in
  `copy.rs`), sent without appearing on a card. Each form also says `host_radius_m` itself.
- One feed for every picture, `forms-feed.svelte.ts`. Where players know no world's distance, the 3D picture is scaled by what is built.
- A player's card for a structure still says only what they know as facts, so usually "of its own". Not mended here.

## Not done, and known

- Fudge rows `MG1-*`: the light of distant systems, a mirror's beam in True, a station's pull, and the plain grounds.
- A voyage to a dock ends in an orbit at its height; the ship is then held from its card, as with any station.
- What fits a dock is not worked out. Sheets (mirror, shade) have none.
- SSE3's ring turning time and tether strength have no setting here: they follow from the weight wanted and the materials. The import says so.
- A world with no climate (no air data at all) is not listed among those a structure changes.
- What a stellar engine does to its star is SX1 (`SX1-stellar-engines.md`), and how a hull looks close up is MY4.
