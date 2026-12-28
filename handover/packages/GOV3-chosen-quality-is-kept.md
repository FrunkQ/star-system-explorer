# GOV3: a quality you chose is kept, a hitch is not a slow device (27 Dec 2026)

Alex, 27 Dec 2026: "on all the base shots on earth etc... no vegetation - we dont have on earth?", with a picture from his
own PC: a base in Germany, where forest closes the sky, on bare green ground. Light draws no single plant
(`PLANT_REACH.basic`, agreed for phones), and the ground had dropped to Light. Three causes, all in the choosing of the tier:

1. **A chosen quality was only a starting place.** Set to Full, slow frames still walked the recipe's steps, one of which is
   "drop to Light". Now a tier the person chose, or a view forces, is held (`stepsFrom(..., held)` in `recipe.ts`): the
   steps that change tier are skipped and only the drawn size and the glare give way. The Body globe's own governor
   follows the same rule. Auto is unchanged.
2. **Loading was read as a slow device, then as a hot one.** Measured on Alex's PC (main, Auto, Germany, 27 Dec): both the
   AMD 890M and the RTX 4070 were placed at Ultra; while the ground was read the page stalled for up to 5 s at a time with
   runs of 0.1 to 0.5 s frames between, the governor took five steps in seconds, and the heat watch (three steps in a
   minute) held the visit at Light after 13.5 s and 9.3 s, the last step for one frame of about 100 ms. Both then ran at
   60 a second. Now a single hitch takes no step anywhere (two slow frames together, or half of them, or a quarter over a
   longer spell); and where the device was measured quick (placed at Full or Ultra, `sureOf`) the slow frames must
   keep coming, 24 of them and a full second, before a step. So the heat watch hears only of real slowness. Light and
   unmeasured devices still give way after two long frames, so a press on a slow GPU waits no longer than before. The
   stage also takes GOV2's `FrameTimes`, so a lone gap over 250 ms is a pause there as it is on the globe.
   A first run of this on the PC (AMD, Auto, 27 Dec) kept its trees to the end, but still took three steps in slow spells
   of loading over a second long, and the heat watch capped the visit at High. Frames were back to 5 to 8 ms between the
   spells, which a hot device's are not, so ten easy frames since the last step now clear the heat watch's count.
3. **Nothing said so.** `TrueStatus.lowered` says what Auto has stopped drawing, in the recipe step's own words, also after
   the heat watch has made Light the place it starts from. Only the drop to Light says so on the picture (a line in
   the HUD): it is the one that takes things away. The ground's
   note says why the picture is drawn as it is.

## Second part: Auto climbs back (27 Dec, after PR 1385)

Runs of the merged code on the PC with its processor busy: Full kept its trees; Auto fell to Light on both cards by 13.4 and
19.9 s and stayed there, at 5 ms a frame. Two causes, plus one from the first runs:

- **The step back up was reckoned at two speeds.** The drawn level's cost used the device's measured speed and the richer
  level's did not, so on a quick card the richer one read about three times too dear. Both now use it (`#estimate`).
- **Heat was judged from the first frame.** A step now counts towards it only once the view has kept its budget for a minute
  in all (`WARM_MS`). The three heat tests warm the device first.
- **The frames after a freeze were judged.** Live on the PC with the two fixes above, Auto climbed back but see-sawed: each
  change of tier froze the page 3 to 4.6 s (the ground and plants are built again), the next second of frames ran at about
  20 ms, and Auto dropped again, four and five times in 150 s. On a device measured quick, the four seconds after a gap of
  250 ms or a change of tier are now left out (`TAIL_MS`), up to 30 s of them in a row, after which it is judged slow
  after all. A climb that does not last 15 s is lost: after one to Ultra, or two to
  a tier with plants, Auto stays put. Live on the PC after this, 150 s each: neither card fell to Light or was called hot,
  both kept their trees; the RTX 4070 settled at Ultra, the AMD 890M at Full (Ultra costs it 23 ms). Time frozen, nearly all
  while the ground loads, fell from 47 and 45 s to 25 and 27 s.
- **A step was taken on a quick frame**, with only the average still high. It is now taken only on a slow one.

## Checks

- `true-run.test.ts`: Full and Ultra keep their tier and plants at 900 ms a frame; Auto lowered says what is gone, for
  frames and for heat, and a device placed at Light by its own speed does not; hitches never cost a quick device its tier.
- `ground-plants.test.ts`: a wood at Full after a hundred slow frames draws trees, far cards and bushes; Light draws none.
- `governor.test.ts`: single hitches of 60, 120 and 240 ms take no step; frames slow half the time, or one in four, do.
- `governor.test.ts` also plays the bursts measured on the PC: no step when measured quick; down within two seconds when
  every frame, or every other, stays slow.
- Each was seen red with the change taken out. No limit, budget or press time was changed, nor what Light draws.

## The rain disagreement (looked into, not changed)

Living cover and the weather card read the same band rain. Living cover then takes off what the place loses by lying inland
(`layers.wetness(d) / band_wetness(lat)`, `living.rs`); the weather card (`sse-weather/src/place.rs`) does not. Year means:

| Place | Card, mm a day | Water the ground gives up, mm a day | Moisture (given up / could be) |
|---|---|---|---|
| Kansas 38, -98 | 1.62 | 0.13 | 0.05 |
| Iowa 42, -93 | 1.22 | 0.15 | 0.06 |
| Ohio 40, -83 | 1.42 | 0.13 | 0.05 |
| Germany 51.07, 9.99 | 3.95 | 1.81 | 0.87 |
| Sahara 23, 10 | 0.15 | 0.03 | 0.01 |

So there is one rain climate, and the card leaves out how far inland the place is; the inland drying itself is far too
strong over North America. Making the card agree today would only show the wrong, near rainless figure in both places. It
belongs with the inland rain fix in the core lane: mend that first, then have the card read the same place share.
