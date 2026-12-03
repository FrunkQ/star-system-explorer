# GW4 the desk rename (guided walks, part 4)

Track GW (`status/guided-walks.md`). Thread "Build guided walks for the front page", 29 Nov 2026. Alex's ruling: the proposal "Start sheet rethink", question 2, "Yes to all" (29 Nov 2026 21:48 UTC): the app's Build and Run desks are renamed Edit and Play, to match the front page's groups.

## What changed
- The desks' words only: `SHIPPED_DESKS` labels in `ui-contract/src/desk.ts` (Edit, Play), and every place a person reads the desk's name: hints, notes, captions, the Help keys line, the object menu's "On Edit: ..." lines, "Keep on Edit…" in Look ahead, the walks' targets and turns, the start lines. Comments that name the desks follow, so the code reads the same as the app.
- Not changed: the desk ids (`build`, `run`), which saved campaigns, preferences and screen documents carry, so nothing kept is lost; the keys (V, E, R: E fits Edit, and P is already The physics); the thread name "Run desk and players' side"; old What's new entries. A new What's new entry says the desks were renamed.
- The ruler's play button is also called Play (its accessible name). Tests that press the desk find it inside the Desk switch, as `desk()` in `tests/ui/nav.mjs` always has; a test that wants the clock's Play is unchanged.

## Checks
- `npm run ui:test` (the desk test's words follow), `svelte-check` clean.
- Every browser test whose words changed was run on the build, with `start`, `guide`, `walks` and `walk` (press budgets unchanged; only the desk button's name in the walk test changed).
