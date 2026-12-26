# Status: one time pipeline for every scale (track TP)

Owner thread: **"Finish the time pipeline"** (Opus, from 6 Dec 2026), adopting TP2 the rest, TP3c, TP11 part 2, then TP5, TP9, TP6 and TP8. Before it: thread "Make time work between dates" (Opus, 29 Nov to 3 Dec 2026; TP3a, TP3b and TP11 part 1 merged), opened on Alex's yes to the systems audit (`status/systems-audit-2026-11-29.md`, recommendation 3). Earlier: the note by "Check how time scales fit together" (Fable, 26 Nov); TP1 by "Stop dates losing their seconds" (Opus, 26 Nov). Missing pieces found while closing loops are adopted here as they come (Alex, 29 Nov: "we'll adopt those as we come to them"); see "Found while closing loops" below.
Design: `design/SSE4-time-scales-design.md`, **ACCEPTED by Alex 26 Nov 2026 23:27 UTC** ("i agree with all": the eight questions of its section 12), with his four rulings in its section 12A and `decisions.md`: the Big Bang is defined to the second so "now is now"; time is not capped (fine time in whole seconds, then a slower deep time to the end); the ruler ends in a break with late events as dated marks after it; everything runs to the end of time that way, galaxies included (the note's section 12B lists what still happens late). TP is a code only, never shown in the product.

What it is, in one line: the kernel's handling of many time scales is half in place (whole-second universe time, life lines read at any date, event streams keyed by time bin, look-ahead branches, one accepted clock), but the joining is not; this track makes one axis with named anchors, keeps floats to differences, allows three shapes of process (line, stream, march), gives one hand-over rule between scales (follow, jump, window), one op for "what happens between two dates" (marks), and one clock that paces play from those marks.

## The audit's findings (main at `152f4d3`, 26 Nov 2026)

Sound, with where: the note's section 2.

Not sound, each with file and line in the note's section 3:

1. Four zero points for time (the screens' star age in years; Sol's 2,000 years before J2000; the default calendar's 1 Jan 2000; the cosmos's Big Bang), bridged by a convention in `dated`.
2. The app never calls the kernel's `set_campaign_now`. The ruler's clock lives in the screen's state in years; seven views that ask the kernel for now get nothing and use zero.
3. Absolute times in floating point. Proved by a temporary test (removed): at a star's age `orbits_at` gives 3 distinct positions in 64 one-second steps (a low station jumps 424 km, an Earth 1,135 km); at 13.8 Gyr, 2.
4. Ageing in two legs differs from one. Proved by a temporary test (removed): the Solar System to 14 Gyr, against stopping at 9 Gyr with what the write-back keeps: Earth's final e 0.0199 against 0.0086; Mercury engulfed 1.3 Myr earlier. Cause: the stepper's grid depends on the dates asked from and to, and `aged_event` keeps three of six orbit elements at the step before the date.
5. Nothing finds short events when play runs fast.
6. Nothing decides when to slow down.
7. Whole seconds stop at 292 billion years and `UniverseTime::years` wraps unchecked in the release build (arithmetic, not run).
8. Galaxies stop at the present while stars age on; not in the fudge register.
9. The coordinator (H11) is used by nothing in the kernel; mass loss is always treated as slow; close pairs are aged one star at a time.

Not audited line by line: weather, surface, life, navigation (time inputs read only).

## Packages

Built (checked against main at `2e0e55e`, 29 Nov 2026): TP1, TP1b, TP2a (first slice), TP4 and TP4b (web and native read a JSON number alike, `packages/TP4b-web-numbers.md`). TP3 is being built in three parts by this thread (below). Nothing else is built. Built against TP6 before it exists: the Run desk's "what is due" and "Jump to a date" (TM3b, `ui-contract/src/due.ts`), which today always get an empty answer.

**TP2 and TP3 need each other**, so TP3 goes first in parts: TP3a holds the screens' time in whole seconds on the axis they already use (seconds since the viewed star's birth); TP3b takes the small piece of TP2 it needs (the campaign's own system gets a birth second) so that the kernel can safely be told the campaign's now; TP3c finishes the screens. TP2 then moves Sol and the rest onto the one axis. Golden notes are expectations. Released to build on Alex's yes: all of TP1 to TP9; TP10 needs its own short design first. Order: TP1 first and alone; then TP2 and TP4 side by side; then TP3, TP5 and TP9; then TP6; then TP7 and TP8. Core golden (`tests/golden/contract.jsonl`): TP2, TP5, TP8, and TP9 if `UniverseTime`'s stored form changes; TP1 is expected to move none.

| Package | State | Owner (proposed) |
|---|---|---|
| TP0 the audit, the note in `handover/design/`, this file, the row in START-HERE | done, 26 Nov | this thread |
| TP1 `Instant` in `sse-core` (`since`, `angle_since`, checked `from_years`); `orbits_at` on dates; the one-second test at 4.61 and 13.8 Gyr seen red first; shrink-only ledger `packages/TP1-float-dates.txt` (a cargo test, and `tests/ui/float-dates.test.ts` for the screens). Log `packages/TP1.md`. TP1b: flares and the flight log on dates (one core golden line, `activity_read`); nav's own ops and the screens wait for TP3; prominences and regions still on double dates | TP1 done 26 Nov (PR 661; PR 672 ledger catch-up); TP1b done (PR 676, on main) | kernel |
| TP2a first slice (RW17 part 2, thread "Make eclipses happen on time"): `present_s` stated in base-cosmology; `birth_s` reported by `resolved_system` for every system; the screens draw at `birth_s` + age; the Sol door opens on the device's present through `set_campaign_now` | built, see below | eclipses thread |
| TP2 the rest: `time.present_s` on the root, `system.birth_s` as a written fact, `dated`'s convention removed, Sol moved onto `present_s` (list below) | built 6 Dec (log `packages/TP2.md`): one zero `present_s`, `SystemSpec.birth_s` in whole seconds, the campaign's now a date, Sol on `present_s`; in review | this thread |
| TP3 the clock object `sse.clock/1`; the screens write `set_campaign_now`; `now_yr`, `campaign_now_yr`, `campaign_epoch_yr`, `clock_yr` become whole seconds; save migration. **TP3a**: `ui-contract/src/clock.ts`; the workspace keeps the clock in whole seconds and its years are read-only readings of it; saves keep `sse.clock/1` as digits (old saves read from their years once); the picture clock subtracts whole seconds. **TP3b**: the Run desk's clock and the ruler's readouts in whole seconds (a 14-day jump lands on the minute); the kernel is told the campaign's now, moved by the campaign's own span from where it stands (so the axes never mix), which the seven `campaignNow()` readers and the ageing of adopted systems then follow. The read-back of an adopted system at a time in view away from now moves to TP11, where it can change something. **TP3c**: the ruler, the players' copy (`clock_yr`) and the remaining year readers in seconds; the screens' ledger lines to zero | TP3a done 29 Nov (PR 776); TP3b done 29 Nov (PR 785, log `packages/TP3.md`); TP3c built 6 Dec with TP2 (the clock in universe seconds, no re-anchoring, the flight door; log `packages/TP2.md`), in review. Players' `clock_yr` and record writes dated by `at_yr` left for the next PR | this thread |
| TP4 process declarations (shape, own time, anchor) and the pace ladder; op `pace_ladder`; shrink-only check | built 27 Nov (thread "Build the time line's next step"); log `packages/TP4.md`; area `time`, core golden unchanged | kernel |
| TP5 marches made path-free (grid from the star alone, full orbit state, checkpoints, exact-date write-back); two-legs test seen red first | released; needs TP1; core golden slot | this thread, after TP2 |
| TP6 `happenings`: one op for marks from lines, streams, kept look-aheads, voyages and rule ticks | released; needs TP4; area `time`. The Run desk already asks for it (TM3b) | this thread, after TP9 |
| TP7 pacing on the ruler and the Run desk clock (Free, Catch, Stop at); natural paces by name; "what you passed"; the pace ladder strip; the ruler's break, the late marks after it and "next change". Mock-up to Alex first | released; needs TP3, TP6; with TM3b | chart room, three desks |
| TP8 follow, jump or window as one kernel rule; the supernova and fast nebula as jumps; the general window; the rights check and determinism classes (from the deleted coordinator) for windows with an outside suite | released; needs TP5; core golden slot. Binaries (BX2 part 2, "a supernova is a jump") lean on it | this thread, after TP6 |
| TP11 a catalogued system read at any date: a measured star is a line anchored at its measured date (march rule, point 1), so its luminosity, radius and temperature come from its life line at the date asked and the climate is re-read from them; `resolved_system` takes `at_s` as digits; a look-ahead snapshot carries each world's temperature and surface, not its orbit only (found 29 Nov, items 2, 4 and 5 below) | part 1 done 29 Nov (PR 789, log `packages/TP11.md`); part 2 built 6 Dec with TP2: `at_s` as digits, the app reads an adopted system at the time in view, `RULER_AGES_NOT` and "Look ahead to" removed; in review. Left: a look-ahead snapshot carries each world's temperature and surface: **one kernel answer to "this world at this date"** (its sea, air, gases, warmth and star) that the card, globe, climate and ground all read (Alex, 26 Dec 2026 21:26: "yes to all"). Since GD2 only the ground view's `read_living_cover` gives it | "Show a star's death from the ground" |
| TP10 every scale's future: galaxy rings and merger trees run forward, the web's horizon, late streams at cited rates, black hole ends (the note's 12B) | needs its own short design first (Fable, with the cosmos and galaxy owners), then TP9 | cosmos, galaxy |
| TP9 time to the end: checked conversions; deep time past 292 billion years with one ordering; look-aheads and marks across the change-over; far eras as marks; until TP10, the galaxy past the present labelled and registered | released; needs TP1 (marks part needs TP6); core golden slot if the stored form changes | this thread, after TP5 |

## Found while closing loops (adopted here)

Missing pieces found by this thread, each with what was checked. They join the packages above, or go to their owner.

1. **The kernel's campaign now could not simply be written by the screens** (29 Nov, read in `crates/sse-kernel/src/clock.rs` and `App.svelte`). The kernel ages every system by the latest campaign now minus the first. The screens' systems sit on three axes (the campaign's own system from its star's birth, `birth_s` treated as 0; Sol on J2000 less 2,000 years; generated systems from the Big Bang). A first write on one axis followed by the Sol door's write on another would make every system 4.6 billion years younger. Closed in TP3b: the screens never send their own axis; they move the kernel's now by the campaign's span from wherever it stands, starting at the universe's present (`present_s`) when nobody has set it. The base cosmology pack is not on the browser's stack (the kernel compiles it in), so the shell reads `present_s` from the pack file served beside it.
2. **Adopted systems are read back at the kernel's present only** (29 Nov, `App.svelte`'s scene effect calls `resolvedSystem(system)` with no date). So for a system the campaign holds (the Solar System, an adopted world) moving the ruler or the campaign's now moves the orbits and the spin but not the physics: the facts stay at the kernel's present. The campaign's own (fixture) system does re-derive every thousand years. A likely part of "the time sliders do not change anything physically"; the thread "Find controls that don't work" is tracing the symptom. Also: `resolved_system`'s `at_s` is a JSON number (`at_s?: number`), so it can only carry a date to 32 to 64 s; it should take digits like `set_campaign_now`. TP3b.
3. **Seven views asked the kernel for now and got nothing** (the audit's finding 2): weather on the globe, True clouds, Aboard, Constructs, the sector map and world codes read `campaignNow()`, which nothing but the Sol door set, so they read day 0 or second 0. Closed in TP3b (the kernel is told).
4. **A date on `resolved_system` does not age a catalogued star** (29 Nov, from "Find controls that don't work"): an `at_s` only becomes `shift_gyr` (`adopt.rs` `worlds_at`), which reaches surface tiles, Orbit atlases and the survey epoch. The star's luminosity, radius and temperature are the catalogue's facts, so the Sun reads 1 L and Earth 14.9 C at 9.57 Gyr. Closed for the star's light, size and temperature and the worlds' mean temperature in TP11 part 1.
5. **A look-ahead snapshot moves only the orbits** (`fate.ts` `sceneAt`): the Sun turns red giant correctly, but the worlds' temperature and surface never follow. TP11.

6. **Pluto's thin frost was drawn darker than the kernel's albedo** (6 Dec, PQ3 once Sol read at its real date). The kernel's top-layer pass overwrote the frost mix, and the screens mixed partial frost in sRGB numbers. Both fixed in TP2 (log `packages/TP2.md`).

Items 1 and 2 are now closed differently: TP2 removed the "move by the span" bridge (there is one axis), and `at_s` travels as digits with the app passing the time in view (TP11 part 2).

## TP2, TP3c and TP11 part 2, as built (6 Dec 2026)

See `packages/TP2.md`. In short: one zero (`present_s`); kernel dates are whole seconds from the origin and the campaign's now is a date; the screens' clock holds universe seconds, a plain number of seconds counts from the present, years are a star's age; flight ops cross one door that converts at the edge; Sol on `present_s` (the Sol today pack must be uploaded again as 0.3.0). The TP2a "left" list below is done except record writes dated by `at_yr`.

## TP4, what it left (27 Nov 2026)

- Six declarations in `packs/base-time` (`provides.other.processes`): `star.life`, `system.ageing` (march, follows `star.life`), `orbit.kepler`, `star.activity` (stream), `cosmos.expansion`, `campaign.record` (paced by its own marks). Op `pace_ladder`.
- The check `every_dated_op_is_declared_or_on_the_ledger` (`crates/sse-kernel/src/pace_tests.rs`): 98 ops take a date, 68 declared, 30 on `packages/TP4-undeclared-ops.txt` (only shrinks). **Any thread adding an op with a date field declares its process in the same PR** (time design section 10); an owner who declares a ledgered op deletes its line.
- Owed by the 30: weather, formation, surface, navigation and voyages, the night sky and star cells, the galaxy chart (its own time needs the galaxy's mass inside the Sun's radius as a stack value), nebulae, fields, composition and inventory, and the reads of a resolved system and the sifters.
- TP4b: a JSON number is read as the nearest double first, everywhere (free-form values and packs); typed seconds are untouched. For TP2: from the web, times past 2^53 s cannot name every second (64 s apart today); they need to travel as text.
- For TP6: the declared `marks` are the kinds each process will publish. For TP7: a view names its ops; the ladder says which processes they read.

## TP2a, as built (RW17 part 2, 26 Nov 2026)

Done:
- `packs/base-cosmology` states `present_s` = 435,494,880,000,000,000 beside `now_gyr` (ruling 12A.1); `sse-cosmos` checks it is whole and equals `now_gyr` in Julian years. Nothing reads it yet.
- `resolved_system` reports `birth_s` (whole seconds) for every system with a spec: its spec's birth year times the Julian year. A system read from facts whose star carries `time.j2000_s` now takes that date as its present (`spec_from_facts`), so Sol's birth year is J2000's year minus its age, not minus it from second 0.
- The session reads `birth_s` from the reply's digits (a double would be 32 s coarse). `Workspace.birth_s`; `drawnSecond(birth_s, years)` and `screenYears` in `ui-contract/src/sky-clock.ts`. The chart's orbits, the orbit box and Roll call draw at `birth_s` + the screen's age; pack calendars are read on the same axis (`fromPackCalendar(pc, birth_s)`).
- The Sol door, opened fresh on a clock nobody has set (kernel campaign now unset and no elapsed campaign time on the screen), opens on the device's present: UTC read onto TT with the cited leap-second list (`ui-contract/src/leap-seconds.json`, IERS Bulletin C), sent to the kernel's `set_campaign_now`. A saved campaign or a date the GM set is left alone. A real-sky system's calendar is Gregorian from its own anchor (`skyCalendar`), not a typed copy.
- `session.setCampaignNow` is now a `record` intent (`set_campaign_now`, at_s as exact digits), so players replaying the GM's log move their campaign now too.
- The chart says "As measured", "Plausible" or "Partly measured" from `orbits_at`'s `at[].motion`.
- Proof for the move onto `present_s`: `eclipse_on_time_at_the_universes_present` puts Sol's anchor at `present_s` and gets the 2024 eclipse to its second and 64 distinct places in 64 one-second steps for a measured and a plain body. Seen red (39 s late) with the date turned into a double before the subtraction.
- Browser tests that open the Solar System pin the device's date (`pinClock` in `tests/ui/nav.mjs`, 26 Nov 2026 12:00 UTC); press budgets unchanged.

Left for TP2 and after (not done here):
- Sol stays at 63,115,200,000 until TP1b (flight logs and flares on whole seconds), TP3 (the screens' clock in whole seconds: today a years double, about 30 s at 4.6 Gyr) and the Sol today pack's anchor mapping (its logs and calendar are typed at the 63e9 anchor). The move is then one edit in `scripts/build-base-sol.py` (`J2000_S` read from base-cosmology's `present_s`), plus reading the anchor fact exactly in the shell (`anchorOf` takes a safe integer only).
- `time.present_s` on the universe root and `system.birth_s` as a written fact; `dated`'s convention and `system.now_year` (old saves only).
- The kernel's clock still ages a system from its base age plus campaign time elapsed since the first `set_campaign_now`: Sol opened today counts as 4.5673 Gyr old today, not at J2000 (27 years apart).
- Other screens that turn the screen's years into kernel seconds directly (`yearsToSeconds(now_yr)` for notes, reveals, the cutaway's sweep, the surface's sun): still on the star-age axis until TP3.

## Asks of running threads (sent to the coordinator 26 Nov 2026)

- Eclipses (PR 649 part 2): anchor read from `time.j2000_s` only; the Sol door sets the date through the kernel's `set_campaign_now`.
- CLK: keep "seconds since the campaign epoch"; TP3 puts the kernel's clock under it.
- Binary mass transfer: one window over the pair, kept as lines; a supernova is a jump; write back all six elements with their date.
- Heat flow: thermal history is a march on the body's own grid from birth, kept as a line.
- Three desks TM3b: "what is due" and "jump to a date" come from `happenings` once TP6 exists. (Built against the reply's shape, 26 Nov: `ui-contract/src/due.ts`.)
- Everyone: no new absolute time in a double, no new `_yr` clock field.

## Changes to the note since TP0

- 26 Nov 2026, 21:17 UTC: the march rule (section 6, point 1) names a third fixed anchor, a measured state's own date, at the ask of the thread "Design melting inside worlds" (HF6, PR 666) with the coordinator's agreement. HF6.3 would share TP5's two-legs test harness.

## Questions

All eight answered yes by Alex, 26 Nov 2026 23:27 UTC; questions 3 and 4 changed by his rulings that time is not capped and that everything, galaxies included, runs to the end of time (the note's section 12A). None open.
