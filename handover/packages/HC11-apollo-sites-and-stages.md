# HC11: where Apollo stands on the Moon, and what a lander leaves behind

Thread "Make Apollo and historic craft look real", 28 Dec 2026. Two faults found by "Add drivable ground vehicles".

## Where they stand

The landers, experiment packages and rovers took GCAT's places. They now take the ones measured in Lunar Reconnaissance Orbiter pictures: Wagner,
R. V. and others 2017, *Coordinates of anthropogenic features on the Moon*, Icarus 283, 92 to 103, with the same lander figures in NASA NSSDCA's
Apollo landing site table. The table is `SITES` and `PARKED` in `scripts/spaceflight/build_departed_logs.py`. The figures were read in web search
results quoting the two tables and NSSDCA's page for each lander; the hosts themselves are closed to cloud sessions, so check them against the
paper when it is in hand.

| | was off by about |
|---|---|
| Eagle (Apollo 11) | right already |
| Intrepid (12) | 15 m; its experiment package stood on top of it, now 130 m away |
| Antares (14), Orion (16), Challenger (17) | about a metre or less |
| Falcon (15) | 275 m |
| The three rovers | stood inside their landers; now where their crews parked them, 80 to 140 m away |

A rover or experiment package is docked to its lander until its crew set it out. While a rover is being driven about it is shown at its last
parking place, marked estimated: the drives are not in the logs.

## What stays when a lander leaves

The cause was in the import. GCAT files a lunar module as three records: the lander down to the ground, the ascent stage from lift-off on, and the
descent stage as a component. The import kept payloads only, so nothing was left on the Moon. Two more faults hid behind it: the first record was
drawn as an ascent stage alone and the second as a descent stage, so the cabin stood on the Moon and the legs flew home; and Apollo 11's logs had
no GCAT id, so its lander was not drawn at all.

- `import_gcat.py` keeps whatever a payload lifted off from that is not a payload itself, with `left_by` naming what left it. In today's GCAT that
  is the six descent stages and nothing else: the Luna and Chang'e landers were payloads already.
- `build_departed_logs.py` starts such a log at the lift-off and gives the lander's log a split naming it.
- `build_craft.py` draws the three as a whole lander, a descent stage and an ascent stage.

## For All Mankind

The same in that pack: `Craft.leave_stage` in `scripts/for-all-mankind/build_timeline.py`, used for every lunar module and for both Soviet LK
landings. Its larger lander (LSAM) flies up whole. The LK is now two designs as well, `lk-landing-frame` (1.7 t) and `lk-ascent` (3.8 t), split
from the whole lander's figures (NASA NSSDCA 1970-103A; russianspaceweb.com/lk.html).

## Seen from near enough

"Here on this day" set a visitor down 220 m from anything, a distance chosen for bases, from which a lunar module is a speck. `visitHeld` in
`Surface.svelte` now goes by the thing's own size: 20 m plus twice its width, and never more than 220 m. One then steps from the craft
towards it, at most half the way (`stepNearer`), so that beside a small thing one does not start beyond it, looking away.

## Rebuilding

`build_departed_logs.py` and `build_logs.py` take `--only`, to write named logs and leave the rest. That was needed: run in full today, the first
changes about 230 logs (courses round the Sun solved against planet places that have moved since) and the second drops the Horizons courses. Both
are older than this work and are not fixed here. `log_index.py` writes `logs/index.json` alone. The catalogue took its six new rows and nothing
else from the 28 Dec 2026 GCAT.

## Not done, and known

- Eagle is one log from undocking to the end, so its ascent stage is still drawn with the descent stage on after lift-off. The others are two logs.

The ground they stand on is measured now too: `L7-real-ground.md`, parts 5 and 6.

**On its own feet** (`gearFeet` in `ground-built.ts`, 28 Dec). A built craft stood on four points at its body's half-width, 2 m out, so on rolling
ground its real pads, 4.55 m out, went under: two of four at Apollo 11 and 12. DL1's `tailFeet` stands a craft on its plain legs where
each is a part. Legs drawn to a form now stand where the form's pads are: the lunar module's gear is one part, and the For All Mankind landers'
drawn feet reach twice as far as their plain legs (6.45 m against 3.02 for the LSAM). Three pads on the ground, none in it (test in
`ground-built.test.ts`). The LK's gear still has neither, so it stands on its body's width. Seen in the app at all six sites.

## Checks

`crates/sse-nav/tests/sol_today_logs.rs` (places within 5 m, stage for stage, models), `tests/ui/held-here.test.ts` (what "Here on this day"
shows at Hadley and Tranquility before and after).
