# JB7: giants settle, and roll with the clock

Alex, 4 Dec 2026, answering "folds then traced?": "Solid. Please go on. Doing them all together makes sense."

## What it does

- **Settle (JB5, stirring on).** `STIR_BY_DEFAULT` is true and the default mode is `settle`: the mixed face comes with
  the face, the folds replace it (about 1 s on an RTX 4070, 1.3 s on the processor at 256 wide), then the traced still
  (6 to 16 s on the RTX 4070; skipped on a software device). The traced still waits for the folds so the two never
  hold the GPU at once. In node only the mixed face is made. `?stir=off|settle|trace|folds|mixed` still asks for one.
- **Rolling (JB7).** While the clock runs, a giant's face in System 3D is read on the GPU from upstream along each row
  by its own zonal wind since the face's date (`gpu-face-roll.ts`), capped at 4 days. The system chart reads a fresh
  face every 2 days of clock while it runs (the folds alone, shown once built, never the mixed face between), and
  the whole settle once the clock stops a quarter day or more from the face's date. Fudge row
  `jb7-giant-face-rolled-by-its-jets`.
- **Storms whole.** On AC-ProArt (4 Dec) Jupiter's great oval was missing from the folds and the mixed face:
  - the folds carried cloud inside a storm by its row's wind, but the face draws each storm where it stands on the
    table's date, so the storm's interior read band cloud far away and its colour was drawn out as flecks along the
    row. Now a place inside a storm drifts with the storm and is read in its frame on the table's date
    (`Folds.stormRate`, GPU places carry the drift in B); places outside every storm read a face with the storms taken
    out (each row's colour), so no streaks. Test "a storm is carried whole" (red without the fix: 59,075 km off);
  - the mixed face kept each storm at its coarse `track` point, 34° from where the face draws Jupiter's oval. It now
    keeps them at their own places for the day.
- **Undrawn GPU bands.** One fold in five drew the grey disc again on AC-ProArt after PR 928. Each age is now cleared to
  alpha 0, every drawn place writes alpha 1, an age with places left undrawn is drawn again whole, and a second miss
  folds on the processor instead.

Third look (a31aa5a3): stopped loads clean (face 14 to 16 s, folds 18 to 21 s built once, traced still 31 to 36 s, no grey disc); fresh folds while playing, but only about once per 15 s of play (a face read takes that long, so the roll waits at its 4-day cap between); the re-render after a stop built but refused (the swap matched the picture itself; now each world's latest read wins, by a count); the Great Red Spot still streaked while playing (storms now held as ovals in the roll; `?roll=off` draws faces unrolled, to tell the roll from the face).

## Not yet

- AC-ProArt, 4 Dec (b6fe0f86): the folds and traced still were built but never reached the screen, and a jump never re-rendered: the side globe or the background warm-up read Jupiter before the chart, so the chart's own hooks never ran, and faces read that way carried no date to roll from. Now every reader's stirred picture reaches the chart (`onStirred`), faces carry the kernel's date (`AirLook.at_s`), the running clock is noted store-wide (only folds while it runs), and the chart re-reads on the clock starting or stopping and once a second while a face is two days old. Second look (b28313bc): stopped, the stages reach the screen (face 14 s, folds 19 s, traced still 32 s); but no fresh face while playing or after stopping, the Great Red Spot smeared along its band while playing, and 1 load in 5 stayed grey. Causes and fixes:
  - every face was read for the campaign's now, which the picture clock does not move, so a re-read hit the kept picture for the same date. The chart now reads a giant for the picture clock's date (to the hour);
  - the roll sheared storms with their rows: each of the 8 largest storms off the poles is carried whole at its centre row's drift (the first build of this never ran: TSL drops a `Loop` or `If` built outside an `Fn`, and a float uniform array misreads, so the storms stayed sheared. Now inside `Fn` with vec4 slots; checked in headless WebGL2: after 100 hours the storm's rows all read its own source column while the rows outside read their jets);
  - a stirred picture that came before the face was stored was dropped; it now waits for the face;
  - two readers of one world both built its folds; the second now takes the first's.
- The bar per device (5 s desktop, 10 s laptop, 15 s phone): today every GPU device builds the traced still.
- Neptune is still built first whichever giant is chosen (every giant on the page is stirred).
