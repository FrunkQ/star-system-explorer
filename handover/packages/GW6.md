# GW6 the walks on a phone (guided walks, part 6)

Track GW (`status/guided-walks.md`). From the live check on Alex's PC (RTX 4070, 3 Dec 2026, notes and screens on the PC at `C:\Development\sse4-project-files\sse4\handover-screens\GW-live-screens\`): every walk finished on desktop, 3 of 10 on a phone.

## What changed
- The walk's sheet on a phone sits at the foot, or just above the control when the control is where the sheet would be, so a caption never covers its own target (Look ahead, Throw away, the clock).
- A missing control is waited for: after 2.5 s the step says "Still opening: it will be here in a moment.", and only after 25 s "It isn't on screen here. Next moves on." (the postcard button took 10 to 13 s live, the landing sites 21 s).
- Steps can be for one size of screen (`size: "phone" | "wide"` on a step, `GUIDE_PHONE_W` = 640 px). Ask why on a phone opens More for Depth and Ask; Build a ship on a phone closes the broker's card before What can it do?.
- Run a game's clock step points at the clock's first step, which a phone shows (the rest are under "…").
- Build a world's Undo step is done when Redo becomes available (the undo happened), not when Undo was pressed, so a press before the change has landed does not count.
- A front page option with a kept campaign opens in the system the last visit was in (Carry on's place), so someone who was in the Solar System is not sent back to Kestrel.
- `tests/ui/walks.e2e.mjs` plays 8 walks at phone size too.

## Found, not the walk's (told to the coordinator)
- A phone has no Undo: the stage's tools are hidden under 760 px and More has none. Build a world's Undo step says it is not on screen there.
- After Undo the card kept showing the changed value until the selection changed (Mars "about 0.256 AU" with Undo spent and Redo live). The walk's teardown is not involved.
- Land on a world on a phone: the ruler and the chart's notes cover the bodies low on the chart (thread "Fix phone chart taps and dark globes").
