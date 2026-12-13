# WHEEL1: the wheel zooms by how far it turns (13 Dec 2026)

The trailer's "Earth from the Moon" shot (shot 08, filmed on Alex's RTX 4070 on 13 Dec) came out black and took 397 s
against about 60 s for the others. Alex suspected the camera, not the renderer, and he was right.

## Cause
The one camera controller (`packages/renderer/src/stage/control.ts`, `bindCam`) took every wheel event as a whole
1.12x notch, whatever its `deltaY`. The trailer spreads a shot's `move.wheel` over every frame (shot 08: -120 px as 171
events of -0.7 px), so the lens zoomed 1.12^171 instead of 1.2 notches: 29 mm to 295 mm within 20 frames, and by the
end the frame was Earth's unlit side. Each of those zoom steps also re-measured the rest of the system's discs (Venus
and Jupiter drawn, Earth at 335 px), which is where the time went: headless, the shot took 469 s. A trackpad or a
pinch sends the same stream of small events, so people zooming on a laptop got the same runaway zoom.

## What changed
- `wheelNotches(e)`: an event is worth its share of a notch: `deltaY / 100` px (Chrome and Edge send 100 a mouse
  notch), 3 lines a notch (Firefox), a page a notch; a Chrome-on-macOS mouse notch (a multiple of 4.000244140625 px,
  Mapbox GL's tell) counts as one. One event moves at most three notches.
- `bindCam`'s wheel and `wheelCam` zoom by `WHEEL_STEP ** notches`, so a mouse notch is unchanged and many small
  events add up to the same zoom as one turn of the same size. Fly's wheel already scaled by the factor's size.

## Checks
`packages/renderer/test/stage.test.ts`: the notch rule, and 171 events of -120/171 px move the camera 1.2 notches
(absolute bounds 8 to 9.5 from 10). Seen red with the old per-event notch (distance clamped to the near limit).
ui:test 1924 pass, ui:check clean, free-camera, in-space and local-galaxy e2e pass. The trailer runner's shot 08,
headless on this build: 104 s (was 469 s), Earth's crescent and the Sun in frame instead of black.

## Not done
- On the trailer's old date (26 Nov 2026, two days past full Moon) Earth from the Moon is a thin crescent beside the
  Sun: true, but a weak shot. The trailer thread moved shot 08 to 7 Dec 2026 (nearly full Earth).
- Look at from the Moon leaves Earth about 7° up and left of the picture's centre headless (not chased).
- `LocalMap.svelte` and the Shipyard's part stretch still step once per wheel event (not the camera controller).
