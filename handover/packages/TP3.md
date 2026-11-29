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
