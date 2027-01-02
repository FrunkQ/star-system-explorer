# FE3j: the sky stays while it is read again (1 Jan 2027)

Found by "Sharpen low-res 3D views" on the PC: at Cape Canaveral on 1 April 2026, in True with the clock at real time, the whole
view turned to thick mist and cleared again every 30 s, for 8 to 9 s each time, on both graphics cards.

- **Cause (ours, since FE3, 27 Dec).** The ground view read its weather again whenever the page refreshed its copy of the
  system (the same Earth came as a new object), and blanked its cloud map first. Without that map the sky is the weather cell's mean: at the Cape 35% cloud and a trace of drizzle, and the rule
  that it does not rain in a gap needs the map. So drizzle was drawn over a clear pad until the map was back. The ruler keeps
  its date in years, which at the Sun's age moves in steps of 30 s: that set the beat. The haze, the sea and the sound were
  blanked the same way; the haze going is the bluer sky in the frame before each mist.
- **Mend.** One rule for all five reads (`KeptRead`, ui-contract): what was last read stands until the new answer is in, and is
  thrown away only when the place changes; one read at a time, the newest of those waiting. They are asked again after a
  quarter of an hour of the world's time or an edit to the campaign, and go by the world's address, not its object.
- **Landing.** Until the cloud map is first in, no rain is drawn: whether it falls on this very place is not known yet.
- `data-cloud-from` says `laying` while the map is read, also when an older one is still drawn, so a film still waits for it.
- **Checks.** `kept-read.test.ts` (four): blanking on every ask, or dropping answers that a newer ask has overtaken, turns it red.
- **Seen here**, software drawing, the same place and date, real time. Before (main 1c1db4e7c): the cloud map went 17 s after Play.
  After: no read in 45 s of running; moved on an hour, the card says "open sky" from before the read to after it. Not yet seen
  on the PC.

## The climate table after a what-if is kept (1 Jan 2027)

`whatif-world.e2e` went red on GitHub: kept, Mars's open climate table still showed the climate from before after 3 s.
Since CF1 the globe's marks are on by default, so a changed line read the climate together with its 60 places, behind
the page's own reads, and the open table waited for all of it. Body.svelte now reads the figures first and alone while
the table is open, and an older line's answer no longer takes the place of the one in front. On two cores of a cloud
machine the kept figures came after 1.2 s, against 2.7 s before. The test waits for them as its other readings do.
