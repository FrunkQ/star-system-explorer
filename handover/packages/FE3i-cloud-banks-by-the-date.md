# FE3i: cloud banks that move on with the date (30 Dec 2026)

Found by "Build a launch pad and film a takeoff": from orbit, Cape Canaveral stood under full cloud on four dry days for which
the weather gives 35% cover.

- **First cause.** Where the cloud lies inside a weather cell is a drawn pattern (`cloud-cover.ts`), and its place came from the
  world's name alone (`coverOffsets`). The comment and the test said a new day has a new pattern, but no caller gave the day.
  A place in a bank stayed in it for good: over 300 days a place given 35% cover had 52%.
- **Second cause, seen in the pictures.** A date typed or stepped to with the clock stopped did not read that day's clouds:
  the chart took "the clock has never run" to mean "still the date the world was read for", and every day showed one picture.
- **Mend.** The pattern's place is a smooth function of the date, 1.5 weather cells a day (`BANK_CELLS_DAY`). Both of the
  clock's key pictures read it where it stands now, so banks move on without a jump; the winds carry them as before. The
  view from the ground lays the same decks (`ground-cloud-patch.ts`), so it follows. At rest the clouds are read again when
  the date is more than an hour from theirs (`decksAreFor`).
- **Cost.** The shader is unchanged: three numbers a layer are worked out on the processor each frame. A date typed at rest now
  costs a read of that day's weather.
- **What agrees with the weather.** A place's cover over the days, within 0.06 at three places over 300 days. On one day it
  can still be overcast or clear at 35%: the share is kept over a patch of several cells (FE2), not at a point.
- **Checks.** `cloud-cover.test.ts`: the share over the days, one day against the next, a minute's move, the same banks read fresh
  or moved on by the clock. All red with the date left out.
- Pictures: project files `sse4/handover-screens/FE3i-screens/four-days-before-after-software.png` (software drawing). Not
  yet seen on the PC.
- Left: when the clock stops, the picture goes from the carried banks to the date's own, as before. The rate is one for every world.
