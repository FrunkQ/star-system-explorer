# Status: guided walks and the new front page (track GW)

Owner thread: "Build guided walks for the front page" (Opus, opened 29 Nov 2026 21:48 UTC); only that thread edits this file.
Design: the top-level design (`design/SSE4-top-level-ui-and-onboarding.md`), section 3.2 (tours are saved places), section 10 (the animated guide: an inked pointer shows the gesture on the real control, then "Your turn") and 17 (guide ruling: the box with the curved inked arrow, captions in Tars's voice, no mascot). The new ten and how they behave: the proposal "Start sheet rethink" (https://claude.ai/artifact/UmMbsKnWHxUnswYyD3iHwJ, thread "Rethink the front page options"), to which Alex said "Yes to all" on 29 Nov 2026 21:48 UTC (cmsg_01GfHXPYo5jriztTyorb19BHBhLDZXwmpqppSVrET47H3A).

What Alex asked (29 Nov 21:44, cmsg_01GfHXPYo5jriztTyorb19BHApxSZ14mgfktSKD9gSzkK5): each front page option walks the person through a main feature by doing it, "get the main [features] in their head"; the rest they find by exploring.

His rulings that bind this track (the proposal's nine questions, all yes): the new ten (Edit: Build a ship, Build a world; Play: Run a game, Plan a trip, Find tonight's story, Land on a world; Explore: Age the Sun, Send a postcard, Zoom all the way out, Ask why); grouped by desk, toolkit first, with the app's Build and Run desks renamed Edit and Play to match; every option opens in the Solar System unless a campaign is open; the 42 headline lines checked and the over-promising ones reworded or held; text entries; the guide system built once with the walks as data, the front page change waiting for it; a walk runs the first time only, then "Walk me through it" beside the option; "Grow a new system" gets a walk; "Send a postcard" replaces "Take a photograph" and "See in other light" is a step in the postcard walk.

Standing rule for every walk: a walk never promises what the app does not do. A step that needs something not built carries `needs` and is left out; a walk with nothing honest left is held (`needs` on the walk). The light step of the postcard walk waits on the globe drawing other bands (thread "Unify the lens system").

| Package | State | Owner |
|---|---|---|
| GW1 the guide system: `sse.guide/1` documents (`ui-contract/src/guide.ts`), the walk component (`shell/src/guide/Walk.svelte`, `find.ts`), `?walk=<id>`, one walk (Zoom all the way out) | merged 29 Nov 2026, PR 805 (`packages/GW1.md`) | this thread |
| GW2 the walks as data: one per option of the new ten, and Grow a new system, each played to its end on the build by `tests/ui/walks.e2e.mjs` | built 29 Nov 2026, merged 30 Nov 2026, PR 809 (`packages/GW2.md`); Find tonight's story held (fault 1 there) | this thread |
| GW3 the front page: the new ten by desk, first press walks, "Walk me through it" after; options open in the Solar System unless a campaign is open; the 42 lines checked | built 29 Nov 2026, merged 30 Nov 2026, PR 809 (`packages/GW3.md`); nine of ten show (Find tonight's story held) | this thread |
| GW4 the desk rename (Build to Edit, Run to Play) in the app's bar | merged 1 Dec 2026, PR 816 (`packages/GW4.md`); words only, desk ids unchanged | this thread |
| GW5 Take a postcard: one press takes the picture and keeps it as a postcard; the front page option, walk and words follow (Alex, 30 Nov 2026 01:16 UTC) | merged 1 Dec 2026, PR 816 (`packages/GW5.md`) | this thread |
| GW6 the walks on a phone: sheet off its target, waiting before "not on screen", steps per screen size, Undo counted when it happens, options open in the last visited system | merged 4 Dec 2026, PR 975 (`packages/GW6.md`) | this thread |

## Next
- Live check 3 Dec 2026 on Alex's PC: desktop 10 of 10, phone 3 of 10; GW6 fixes the walk's side. Next: press the phone walks again once GW6 is live, and add Build a world and Land on a world to the phone runs when a phone has Undo and the chart's bodies can be tapped.
- Live check 4 Dec 2026 (main 1bb88e14): desktop 10 of 10, phone 8 of 10. Build a world on a phone now walks to Undo inside More, and joins the phone runs. Land on a world waits for the landing panel to clear the clock bar (thread "Fix phone chart taps and dark globes"); add it to the phone runs then.
- Live check 4 Dec 2026, phone only (main a0f8ad37): 10 of 10, 54 of 54 steps with real taps, no errors. Land on a world joins the phone runs; its landing buttons clear the clock bar by 1 px only. Open, not the walks': in Age the Sun, quick taps lose the +20 Gyr step and Throw away (a slow run works), and the walk's "pressed" check can't tell; the change card still reads as standing after Undo. Screens on Alex's PC in `GW-live-screens-3`.
- Find tonight's story ships with its walk (find-a-story), in PR 1272: Stories in the Solar System now reads the Solar System's own facts (GW2 fault 1).
- Press the walks on the live site on Alex's PC (GPU), and on a phone.
- Captions follow Tars's humour setting in the design; GW1 has one plain voice (noted in `packages/GW1.md`).
