# GZT: Grand Zoom timing and recording (7 Dec 2026)

Asked by Alex 7 Dec: time a cold start to a full zoom top to bottom, find the joins,
record the zoom in every view, see whether the levels can be built ahead of the camera
("lay the tracks in front of the train"), and time phone-class machines too.

## What was built
- `scripts/trailer/grand-zoom.mjs`: walks the ladder levels (cosmic web, galaxies nearby,
  galaxy, local stars, system, Earth, Moon, cave mouth, cave inside) in each style
  (True, Chart, 3D, Wireframe), cold then warm, records video, times each level until
  its busy words go and the picture is still, finds joins with ffmpeg, and writes
  `report.json` (schema `sse.grand-zoom-timing/1`), `timeline.json`, `overview.mp4`
  and a contact sheet. Flags: `--gpu --channel chrome`, `--igpu`, `--phone`, `--cpu N`,
  `--levels`, `--styles`, `--no-journey`. Speed numbers are a record, never a gate.
- `tests/ui/nav.mjs`: shared `BUSY_WORDS`, `drawn(page, limit)` and `kernelAsk`
  (ladder.mjs now uses the shared one).
- `descent` level (and ladder rung) for the GM's zoom down onto Earth's ground (PR 1060).
- Grand Zoom view: More > Grand Zoom, or a link `#chart/...?from=web`. The journey
  player now has our galaxy as a step (Galaxy 3D on its camera port, `place`/`near_kpc`/
  `journey` props) and closes in on the system's star cell when the system has a star
  slot, then fades onto the place's own screen. Without a star slot it stops at the
  whole galaxy and says why (no invented place).

## Numbers (seconds, cold / warm), RTX 4070, Chrome WebGPU
| Level | True | Chart | 3D | Wireframe |
|---|---|---|---|---|
| App up / Sol open | 1.7 / 3.1 | | | 1.3 / 3.4 |
| Cosmic web | 7.4 / 8.2 | 3.2 / 2.6 | 5.8 / 5.4 | 5.8 / 5.4 |
| Galaxies nearby | 10 / 10 | 2.3 / 2.9 | 13.3 / 13.5 | 12.5 / 15.3 |
| Galaxy | 1.9 / 1.9 | 1.2 / 1.4 | 2.6 / 1.4 | 2.2 / 1.4 |
| Local stars | 1.8 / 1.2 | 2.3 / 1.3 | 2.3 / 1.3 | 3.3 / 1.3 |
| System | 2.3 / 2.1 | 1.5 / 1.1 | 2.1 / 1.7 | 1.3 / 1 |
| Earth | 4.3 / 3.8 | 2.4 / 3.8 | 3.6 / 3.4 | 3.6 / 3.7 |
| Moon | 2 / 3.4 | 1.6 / 2.3 | 6.8 / 1.6 | 6.7 / 1.6 |
| Cave mouth | 41.5 / 43.1 | 40.2 / 51.7 | 57.5 / 53.4 | 49 / 54.1 |
| Cave inside | 106.7 / 105 | 109.7 / 145 | 148.3 / 147.8 | 146 / 149.8 |

Download 10.2 MB. Journey player: first two levels ready at 15.6 s.
AMD 890M (integrated): close to the 4070 except True Earth 8.1 s; journey ready 22.1 s.
Phone stand-in (390x844 @3x, touch, WebGL2, page CPU slowed 4x; the kernel worker is
not slowed by CDP, so kernel reads are the fast machine's): Sol 6.9 s; True Earth 21 s
(Chart/3D/Wireframe Earth 4-5 s), galaxy 7.2, local stars 11.7, cave mouth 110 s,
cave inside failed in every style. True Earth is the phone problem: globe work on the
page thread. GZ0 measured kernel reads about 4x slower on a phone stand-in.

## Joins (cold, True, 4070)
Every level change is a cut today except web to nearby (journey player). No blank time
in any join. Biggest picture jump in every style: system to Earth. Earth to Moon jumps
while globe and card values arrive. Local stars to system shows the Kestrel screen with
an empty view before the Solar System. Moon to cave mouth: Land view nearly white
(exposure) under a "Reopened the campaign kept..." toast. Grey "page small top-left"
frames in GPU videos (up to 4 s at the cave) never appear in live screenshots or cloud
video: very likely recorder padding, not proven.

## Tracks ahead of the train
Stately plan (43.6 s): web 0, cluster 1.7, galaxy 4.9, stars 10.1, system 18.2, world
28.6, site 38.4. Built one after another, web is ready at 7.4, nearby 17.4, galaxy 19.3:
the upper levels cannot be hidden on a cold start (the player waits 16-22 s first).
System is ready 3.4 s late, Earth 2.7 s early, landing 34-41 s late.
A second walk is no faster: nothing is kept between visits.
Levers: keep web and nearby results per universe (deterministic) in the kept-results
store (KR2); read lower levels in parallel during the upper wait; an in-universe
"getting ready" wait; the Local stars level in the player (GZ7); the descent
(PR 1060) for world to ground.

## The descent (PR 1060), re-timed 7 Dec evening
New level `descent`: from System True, press Earth, keep pressing Zoom in (waiting while the fact stack lays what
it asked for) until the view hands over to Land, then wait for Land's arrival.
- RTX 4070, live site (main d3ae42ab): 51 presses; hand-over to Land at 49.9 s, arrived 51.5 s, of which 20.2 s
  waiting on the ground levels being built. Lands 3,000 m over 16.85 N 72.27 E (Arabian Sea).
- Cloud (software GPU): hand-over at 331 s, 150 s of it waiting on ground levels.
- The join: the zoom itself is continuous down to the floor, then a cut. Land opens on a pale page reading "Reading
  Earth's surface..." and flashes its landing map before the ground appears, looking at the horizon where the zoom
  was looking down (frames from the cloud run; the 4070 picture brightness drops 0.83 to 0.68 at the hand-over).
  Levers: keep System True's picture up until Land has its first frame, and start Land looking the way the zoom looked.

## Faults found
- Sol from the door has no star slot, so `place_chain` stops at the galaxy.
- Cave inside cannot be entered in this build (scripted entry times out).

## Where the recordings are
PC: `C:\Development\sse4-project-files\sse4\handover-screens\GZT-screens\` (runs A 4070,
B phone stand-in, C 890M, D Wireframe; `share\` holds sheets and short clips), copied to
project files `sse4/handover-screens/GZT-screens/share/`.

## How to run
`node scripts/trailer/grand-zoom.mjs --gpu --channel chrome --out <dir>` (add `--phone
--cpu 4` or `--igpu` for stand-ins). Build the wasm first after main moves crates.
