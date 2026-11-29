# TP3: the session clock, sse.clock/1 (track TP)

Owner: thread "Make time work between dates" (from 29 Nov 2026). Design: `handover/design/SSE4-time-scales-design.md` section 9 (the clock) and section 5 (floats hold only differences); status `handover/status/time-scales.md`. Built in three parts, because TP2 (one axis) and TP3 need each other.

## TP3a: one clock, in whole seconds (29 Nov 2026)

What it makes work on screen: nothing looks different, which is the point. Every time the screens keep (the campaign's now, the time in view, where the campaign's calendar starts, the rate and the pace) is now one object counted in whole seconds, and the years every view still reads are readings of it, so they can no longer drift apart or round a date to the nearest 30 seconds when it is moved from one place to another. It is the base the next two parts stand on.

- `packages/ui-contract/src/clock.ts`: `SessionClock` (`schema: "sse.clock/1"`, `now_s`, `view_s`, `epoch_s` as `bigint`, `rate`, `pace` of free, catch or stop-at); pure moves (`lookAt`, `makeNow`, `stepBy`, `shiftTo`, `reopenAt`, `clockRate`, `clockPace`); `clockYears` (display only); `clockSaved` and `clockFromSave` (digits in the save; an old save's years read once).
- The axis, for now: seconds since the viewed system's star was born, the axis the screens have always counted their years on. `universeSecond(birth_s, s)` is the drawn universe second, the same mapping as `drawnSecond`. TP2 moves the anchor to the origin; the fields keep their meaning.
- `packages/shell/src/workspace.svelte.ts`: `ws.time` is the truth. `now_yr`, `campaign_now_yr` and `campaign_epoch_yr` are getters on it (read-only in `Workspace`, so the type checker refuses any write). New `setClock` and `stepCampaign(span_s)`. Fields are written one by one, so a view that reads only the campaign's now is not woken by a look elsewhere or a rate change.
- The picture clock (CLK) takes its seconds since the epoch as an exact subtraction of whole seconds. A time handed over in years (the ruler's, until TP3c) still carries a year double's grain, as before.
- `App.svelte`: the bookmark jump, reopening a save, the move to another system's present (`shiftCampaign`) and a kept look-ahead all set the clock; the save keeps `clock: sse.clock/1` beside `now_yr` (kept for readers of the save). `MakeSystem.svelte` sets its preview's time through `setTime`.
- Ledger (`packages/TP1-float-dates.txt`): App.svelte 56 to 39, workspace.svelte.ts 8 to 3, MakeSystem.svelte 2 to 1, campaign.ts 4 to 3. An old save's years are read in App.svelte, where they are already counted, and handed to `clockFromSave` as plain numbers.

Checks: `packages/ui-contract/test/clock.test.ts` (a 14-day jump from a star's age lands to the second; 64 one-second steps at the universe's present stay distinct, where the same dates as years do not, which is the red case; looking elsewhere keeps the campaign's now; moving to another system keeps the elapsed seconds exactly; a save round-trips to the second and reopens stopped; an old save reads from its years; a clock with a rounded number is not trusted). `npm run ui:check` clean.

Left for TP3b and TP3c: see the TP3 row and "Found while closing loops" in the status file.

## TP3b: the Run desk's clock in seconds, and the kernel told the date (29 Nov 2026)

What it makes work on screen:
- On the Run desk, every step, tick of Run and "Jump to a date…" moves the campaign in whole seconds. A jump of 14 days lands on the same minute, which before it could miss by one (TM3b's evidence). The ruler's two readouts (time in view, campaign now) also read from the seconds, so the ruler and the clock always say the same minute.
- The universe now knows the campaign's date. Before this nothing but the Solar System's door ever told the kernel, so weather on the globe, True clouds, Aboard, Constructs, the sector map and world codes all read day 0. They now read the campaign's date. Every system the campaign holds (an adopted world, the Solar System) ages with the campaign, because the kernel ages them by its clock.

How:
- `ui-contract/src/clock.ts`: `campaignWrites(kernel_now, present_s, moved_s)` says what to write. The kernel's now moves by the campaign's span from wherever it stands, and a kernel nobody has set starts at the universe's present. `presentSecond(packs)` reads `present_s` from the cosmology pack. The axes never mix: the Solar System's door sets its own date first, and later steps move it from there.
- `App.svelte`: once the clock has been still for 0.75 s it writes `set_campaign_now` (a record, so players replaying the log follow). It never writes four times a second while Run runs. A save reopened or a kept look-ahead sets a new baseline and writes nothing. `scripts/build-shell.sh` serves `packs/base-cosmology.json` beside the shell; it is not on the stack, so no state hash changes.
- `chart-grammar/src/calendar.ts`: `Calendar.epoch_s` (the calendar's start in clock seconds), `defaultCalendarAt`, and `dateParts` / `dateWords` / `timeWords` take whole seconds as well as years, to the nearest minute. `CampaignClock` takes and hands over `bigint` seconds. `TimeRuler` takes `nowS` and `campaignNowS` for its readouts.

Checks: two more cases in `clock.test.ts` (the writes from an unset and a set kernel; `present_s` read exactly as the pack's digits). `tests/ui/time.e2e.mjs` now asserts that the jump lands on the same minute, and that the universe's state hash moves once the jump is made. That assertion was seen red with the kernel write switched off (a 15 s timeout) and green with it on.

Not done here: an adopted system read back at a time in view other than now. The kernel only turns a date there into `shift_gyr`, which does not age a catalogued star, so it waits for TP11.

## Found while closing loops: a cleared campaign kept again (29 Nov 2026)

Main's campaign and fresh browser checks failed on CI after TP3b ("no campaign to carry on"; a kept note after "Clear all data…"). The cause was not the kernel write (it never fires in those flows, checked with a log), but an older race that slower CI loads exposed: an autosave already past its timer when the GM pressed Start fresh, Clear everything or Clear all data finished after the clear and before the reload, writing the forgotten campaign back. "Clear all data…" did not stop the autosave at all. Now `clearStored` marks the page as forgetting and `writeStored` refuses every later write until the page reloads; `clearAll` calls it first. Check: `tests/ui/forget-campaign.test.ts`, seen red without the guard. The p2p unit test's wait for the phone's replay of a V3 adopt now waits on state for up to 30 s (it timed out at 4 s on a slow runner); its assertions are unchanged.
