# FE3e: cloud tops without engraved strokes (29 Dec 2026)

Found by "Make the feature show-off film": Ixora close up in True at two pixels a point, clouds full of thin dark and
bright strokes, worst toward the night side. Seen in software drawing and on the PC's RTX 4070.

- **Cause.** The light on the cloud tops (render-mining item 1). A deck's relief is the same height for a narrow fold as for
  a wide bank, so a fold the flow squeezed to a few pixels stood as a wall: lit on one side, black on the other, well into
  the day. With the relief off, the strokes went and nothing else changed. A drawing three times finer had them too, so
  this was not a sampling fault.
- **Mend.** `STEEPEST_TOP` (gpu-cloud-decks.ts): a drawn top slopes at most 0.08, about 1 km in 12; gentler slopes are left as
  they are. `TOP_MIN_PX` (cloud-cover.ts): only heaps of eight pixels a wave and up get a lit and a dark side of their own,
  fading out by four; what fades is lit as tops too fine to draw. The cover is as fine as before. 0.08 is chosen by eye.
- **Checks.** `deck-folds.e2e.mjs`, "cloud tops by day": with the star 9° to 17° up, the darkest one in a hundred cloudy pixels
  keeps 0.60 of the middle one's light (0.00 without the cap; the gate asks 0.5). `cloud-cover.test.ts`: the slope drops the
  octave of a cell at four pixels a cell while the cover keeps it; fails with the old size.
- Pictures: project files `sse4/handover-screens/FE3e-screens/ixora-strokes-before-after.png` (software drawing). Not yet
  seen on the PC.
- Left: the kernel does not say how the tops vary inside a deck (fudge row rm1-cloud-top-relief).
