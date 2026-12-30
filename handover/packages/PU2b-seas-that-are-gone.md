# PU2b: a world says what became of its sea

Thread "Fix Mr. Wagyu's missing SSE3 oceans" (30 Dec 2026). A user's V3 save brought in an ocean world with bare
ground and a sulphuric acid world with no acid, with no word why.

## What was found

| World | V3 | V4 | Its sea in V4 |
|---|---|---|---|
| Water, 1.96 times Earth's light, 1.14 bar N2 and O2, 2.0 Earth masses | 313 K | 376.5 K | boiled: past the runaway limit (1.14) |
| Sulphuric acid, 0.24 times Earth's light, 0.82 bar N2 with 4.5 % CH4 | 292 K | 183 K | frozen (melts at 283 K) |

Both came across whole. V4's temperature differs, and the sea follows it. V3 gives the first 12.6 K of greenhouse with
no water vapour running away, and the second 102 K for a little methane, where it gives Titan 14 K under thicker air.
Every world tried whose sea V4 boiled away was past its runaway limit (`sse.early.runaway_limit`), so the boil test in
`climate.rs` was left alone. Not checked against a published run of either world.

## What changed

- `sse_surface::climate::sea_gone`: frozen, boiled, or no air to hold it down, in words with the numbers, for any
  liquid, off the same phase lines the climate judged it by. Sent as `sea_gone` on the surface record with the world's
  tiles, only where a sea on record is not liquid; the Body page shows it as "Sea".
- `Layers::lies`: the ground marks a basin as water by its level alone, so a boiled-away sea still read as open water
  (83 % of the first world; 49 % of a frozen what-if ice world). With no liquid sea in the climate the basin is bare floor, or ice where it is cold enough.
- Ethane and propane: the sheet gives them by a saturated-liquid table with no separate triple-point pressure, and
  the climate's substance list passed them over, so no ethane sea was ever liquid. The table's coldest row and ends now
  stand in, as helium's do.

## A day somebody set (same report, 30 Dec 2026)

The first world has an 8.8 hour day its GM set in V3, 0.11 AU from its star. The day came across and the card showed it,
but the climate, winds, ground and life took the world as locked: `keeps_one_face` (CT5) lets the tides outvote any
known turn that is not once an orbit or held in a resonance, because the day on record may be older than the orbit.

- A day somebody set is now the day. `adopt::days_set` reads who last wrote `body.rotation_period`: an authored event
  counts, a catalogue's or formation's does not. In a V3 save every day is written as authored though V3 drew most of
  them, so only one V3 marks as set by its GM counts (`tidalLockManual`, without `tidallyLocked`).
- Such a world's surface record carries `held_from_lock_s`, the tides' own time, and the Body page and the Spin box
  say it. Set the day to the year (the Locked chip) and it is locked again.
- Its mean temperature did not move (376.5 K), so what is said above of its sea stands.
- Not changed: a world with a day nobody set still shows that day on its card while its climate is locked (CT5). A
  world copied with its day set by the copy counts as set by hand. A day set by hand stays when its world is moved, so
  the orbit alone can no longer lock it.
- Checks: `set_day_tests.rs` (V3 set free, V3 drawn, V3 set to the lock, typed here, set to the year) and the held case
  in `a_known_turn_speaks_where_it_is_the_orbits_or_held_by_it`. With the new rule out, the set-free and typed-here
  tests go red. No golden moved for it.

## Open

- Sulphur dioxide seas import but the sheet has no phase rows for SO2, so they are never liquid. Hydrogen cyanide,
  molten sulphur and rock are still left out with a warning (PU5).
- No control in the app picks a sea's liquid.
- Seen once with made worlds, cause not proven: several planets on exactly the same orbit stopped a system's read
  (`sse.secular.tilt_of_amplitude` given not-a-number).
- The boiled-dry world (376 K) still wears a small patch of ice on high ground, 5.9 to 7.9 km up near a pole: 47 of
  393,216 cells. Not from this change, which only touches basins below the sea's level. Cause not looked for.

Seen in headless Chromium (Chart style) with both of the user's worlds: the Day and Sea rows, dry and icy basins, and
the Spin box's Tides row.
