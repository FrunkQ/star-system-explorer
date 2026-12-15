# LR7: the lander settles on the ground

Track LR (status/landing.md). Alex, 13 Dec 2026, from a trailer shot of Land on Mars on the RTX 4070 (the stock lander
level over sloping ground, its downhill pads in the air, its uphill ones in the ground): "our lander should also try
to land: some settling physics needed - no - dont let it fall over - although this would be a hazardous landing area".

## The cause

Land stood the lander at the site's centre, level (heading 0, no tilt), at the drawn ground's height under its centre
only (`groundAt(0, 0).z`), and set that once when it came down. On any slope its feet floated downhill and sank
uphill; and as the ground under it sharpened (a finer clipmap level baked) or coarsened (the eye walking off, so a
coarser level holds its feet), it kept the height it was given and floated or sank further.

## What it does now

- `renderer/src/lander-rest.ts` (pure, no three.js): one mechanism for any landed craft on any world.
  - `settle`: the craft's feet (its footing: pads in its own frame, centre of mass height, leg stroke) read the drawn
    ground. Legs are equal springs, so it settles on the least-squares plane through the ground under its pads (read
    twice, as the tilt moves the pads along the slope); each leg gives within its stroke so every pad touches; a leg
    that cannot reach carries no load and the craft settles on the others; a pad higher than its leg can give lifts the
    craft. A rigid base (a ship on its tail, no legs) rocks onto the lowest tripod that holds its centre. It reports the
    tilt, the static tip angle downhill (the centre of mass tilted to the edge of the pads' polygon: the stock lander
    tips at 39° toward a side, 49° toward a foot), the legs' give and any hanging pad. Gravity sets the load, not the
    angle, so the same rest holds on any world.
  - `touchdown`: the automatic touchdown. If the aimed spot is fit (no steeper than `TOUCHDOWN.tilt_share` of its tip
    angle, 16° for the stock lander, no pad hanging), it lands there; else the nearest fit spot on rings out to
    `TOUCHDOWN.reach_heights` of its heights, the flattest on the first ring with one; else the least bad spot seen. It
    never refuses. `touchdownWords` says where and why ("Hazardous ground: set down 6.7 m east of the aim, as the
    aimed spot sloped 30°; here 8.9°, every foot down."), or nothing on fit ground where aimed.
- `surface-lander.ts`: `LanderPose` gains `slope` (the plane's rise east and north) and `legs_m` (each stock leg let
  out or pushed in). The lander is turned to its plane, each leg drawn to its pad, and its lamps follow the tilt. The
  stock legs' numbers are `STOCK_LEG` in lander-rest.ts (one source for the shape and its footing).
- `gpu-surface.ts`: the shadow key no longer stringifies the ship's whole mesh (it re-sets as the lander re-settles).
- Land (`Surface.svelte`): the touchdown is chosen on the drawn ground, and chosen again as finer ground is baked round
  the aim (a skipped descent comes down on coarse ground first) until the walk leaves where it started or ten seconds
  pass; a walk still at its start follows the spot. The walk starts three heights west of where it set down, and every
  frame the lander is settled again on the drawn ground there, re-set only when that changes (a millimetre, a
  ten-thousandth of slope), so its pads stay on what is drawn at every level of detail. A line on the walk pad says
  when the ground was hazardous (`data-touchdown`), judged on how it rests now (`restedAt`); `data-lander-rest` is
  tilt|metres moved|level for tests. The lamps' cones look out from where it
  stands. The GM's spot rides the landing (`LandingShow.rest`), so each seat stands it on the same spot and settles it
  on its own drawn ground.
- Fudge register row `docs/fudges/0360-interface-and-player-views/lr7-lander-settles.md`.

## Checks

`packages/renderer/test/surface-lander.test.ts`: the drawn lander's pads (three.js's own turn of the group and legs)
are within a centimetre of a rippled 19° slope at two headings; red with the tilt and legs taken out.
`packages/renderer/test/lander-rest.test.ts`: on a 10° slope at three headings every pad is within a millimetre of
the ground (absolute); a bump is taken by the legs; a hole leaves a pad hanging and none under the ground; the tip
angles; a too-steep aim moves to fit ground and says so; a fit aim stays silent; nowhere fit takes the least bad; a
rigid base rocks onto three points. With `settle` put back to the old placing (level, at the ground under its centre),
seven of the nine go red.

## Not yet

- Rocks drawn as shapes are not under the pads (the pads read the baked ground); the rocks thread could clear or
  seat them.
- The descent still flies to the aim; its last seconds do not fly the divert to the chosen spot (the camera rides the
  lander, so the change of place shows only as where it stands).
- A ship's own landing gear, mass along its hull and certified slope (ship design); until then the fudge row.

Headless look (software GL, Sol, stock capsule, midday): a Valles Marineris wall (-5.5, -73) set down 2.6 m west of
the aim, which sloped 19°, standing at 14° on every foot; Gusev (-14.6, 175.4) level on its aim, no line. Screens in
project files `sse4/handover-screens/LAND-screens/`. The real-GPU look on the trailer's own shot is owed.

No golden change; no kernel change.

## Follow-up, 14 Dec 2026: the lamps step at night on software GL

The run-through's lamps step (`tests/ui/run-through.e2e.mjs`, the GM's lamps then `data-lander-drawn=lit` within
15 s) was failing often on CI. Traced frame by frame on SwiftShader (a stage probe of every frame and rest frame, not
committed):

- No frames run on at night: after the True switch each page draws only on a change (the True switch, night, lamps).
  Each such frame's processor part is 10 to 100 ms; the rest is the software GPU drawing it and the browser reading it
  back before the page answers again, about 4 s a page, and both pages' frames share the one GPU process.
- The first frame at rest after the True switch built the running mean's shader (finish.ts) and held the GM's page
  12.5 s while the browser waited for the GPU's whole backlog. Now built with the first True frame, though unused
  then; the first rest frames took 8 to 10 ms of the page in three runs since.
- LR7 adds no frame at night. One fault found: `touchdownNow` kept no key while the aim's level of detail was -1, so
  it searched the whole reach every frame until finer ground arrived. Now kept by its level, -1 included.
- Unlit lamps shrink to nothing instead of hiding, so their glow is built with the lander's first frame. Turning the
  lamps on and off again and timing the second lit frame showed no shader building in the lit frame: what it costs is
  drawing the lamps' light over every pixel (glow off saved 0.7 s, the lamps' sums off 3.5 s, of 7.6 s here).

No wait or budget was changed.

Timed on this 4-core cloud machine, lamps click to the GM's lit mark: main 7.5 and 8.4 s, with this change 7.7 and
10.4 s (noisy; one earlier run of the same build took 20 s). So this does not shorten the lamps step itself: what is
left is the lit frame's own drawing on both pages.
