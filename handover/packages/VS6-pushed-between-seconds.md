# VS6: a ship is pushed between whole seconds too

Status: built 29 Dec 2026, thread "Plan voyages between placed systems". Found by "Direct the promo videos" from reading the code.

## The fault
The kernel says where a ship is on whole seconds. Between them the 3D view carried one that is under way on in a straight line at its last speed (`flownOn`), with its engines' push left out. At 500 g it fell 2.45 km behind by the end of each second, then jumped. Every ship that burns moved in steps, by half its push times a second squared: 5 m at 1 g.

## What changed: one rule, no kernel change
- While a craft of the campaign's own is under way in the system shown, `ShipsFeed` reads the kernel at the date shown and one second later. Both reach the view together (`ViewContext.ships().next`, `CraftHere.then`).
- `flownBetween` (`packages/views/system-3d/src/crafts.ts`) works the push out from the two places and speeds, and moves the craft under it. So it is where the kernel has it on both seconds, whatever kind of course it flies and whatever pushes or pulls it.
- **Engines lit or cut inside a second.** How far the craft came, against how much its speed changed, says when the push began or ended. A push all the way through leaves it halfway behind where its new speed would have put it; one that began late, further; one that ended early, less.
- **A late reading** (a slow screen, or a fast clock): the craft goes on under the push acting at the end of the pair, or straight on if its engines were cut.
- **Stepping back.** The same sum holds before the reading as after it. The app has no backward play: time goes back by steps and by hand.
- **A stopped clock** between two whole seconds now leaves the craft where it was. Before, stopping put it back to the whole second.
- **Players' screens** use the same feed and the same view with their own kernel and their own audience, so the second reading holds only what they may see.

## Checks
- `packages/renderer/test/craft-burn.test.ts`, seven tests, all passing: 6 m after a twentieth of a second and 613 m after half at 500 g; engines lit and cut inside a second; both ends met; late readings; going back; a stopped clock. The last asks the real kernel for a ship lit, burning, coasting, braking and cut, and finds it within a centimetre of the kernel's own place halfway between two readings. It is red with the straight line put back.
- In the running app, True on the software GPU: a Kittiwake leaving Earth at 477.7 g, the clock at real time, every place drawn during the burn recorded (139). They lie on one curve of 4,684.6 m/s², the kernel's own figure, to within 9 m, the change from one reading to the next with them. That screen was so slow that it had one reading for 46 s of the burn, up to 62 s old; the straight line would have been 2,000 to 9,000 km out. The game master's screen only; not run on a players' screen, nor on the PC.

## Also mended: the Destroy button went dead while the clock ran
Found by PR 1456's online `destroy-ship` walk. `DestroyRow.svelte` dropped the hull's limits, and any reading of them on its way, each time the ships were read again. That is every second while the clock runs, so on a slow machine the button stayed grey for as long as it ran (23 s here on two cores; the 20 s replay after a break is one such run). The last answer now stands until the next is here. The walk steps the time and holds the button to staying ready: red three times in four with the old page, green with the new.

## Left
- A ship that turns over with no coast between, inside one second, has its two pushes evened out over that second. It still meets the kernel at both ends.
- Whether the engines are drawn lit, and which way the ship points, still changes on whole seconds.
- The kernel is asked twice instead of once while a ship is under way. The second reading is not asked for ships in orbit, or for history's flights.
