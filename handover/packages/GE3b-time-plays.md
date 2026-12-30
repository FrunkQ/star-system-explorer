# GE3b, third part: dwarfs orbit and come apart as time plays

Alex, 23 Dec 2026: "holding a galaxy level view and advancing time on a million years/sec would mean we see then orbit and
break up slowly - that would be SO cool!" It opens at 100 million years a second; the time bar has the pace beside Run (20
million to 2 billion).

## One read, then no more asks
- Kernel op `galaxy_motion` gives every satellite's path with the share of its stars it still holds, and for every strand
  of stars it lost the strand's own orbit (one lap, its axis, how far each lap is turned on) and how many stars are on it,
  how wide and how deep, over all its time. About a third of a second and 1 MB for a galaxy with 24 to 34 satellites.
- A star keeps its offset along its strand, `lam`: it goes round the same orbit `lam` times as far out and as slowly. So
  `galaxy-motion.ts` places every star at any moment, forwards or back, and a star is followed, never dealt again.
- First try, dropped: places of the strand's beads at several dates, read between. Beads stand too far apart where a
  plunging orbit passes the centre, and stars jumped at 900 km/s.

## The view
- `Galaxy3D` takes `motion` and `moment`. While a moment is given, the galaxy's own light is drawn without its companions and
  two live clouds, rewritten in place each frame, take their place. The disc is grown anew every 200 million years (half a
  billion until 25 Dec 2026, when its reddening showed as a jump), and every 20 million while picture time is held (a film).
- `FrameTime` gained `paces`, `pace`, `again` (Run pressed at today starts 3 billion years back) and `follow` (told every
  frame while time runs or is wound; `go` comes only at rest). Other levels are as they were.
- Placing about 5,000 lights takes 4 to 9 ms in Node on the cloud machine. Not timed on a real graphics card yet.

## Dwarfs look like dwarfs
Two Gaussians, exposed long, were two white rings. A dwarf is now four, fitted to the exponential profile, with 240 of its stars
showing, and the exposure stops short of burning the brightest one out. The still picture and the played one use the same.

## Chart style
Run steps through whole charts there, as before.

## Fudge
GE3b-time-plays.

## Tests
- Kernel `a_torn_star_can_be_placed_at_any_time`: 3,192 places from the tables against the scene's own, today and 3 billion
  years ago, and the stars on each strand.
- `galaxy-motion.test.ts`: no light moves further than its orbit's speed takes it, across the end of a lap too; the light is
  kept; today's moment is today's still picture for every strand of a real galaxy.
- `galaxy3d.e2e.mjs` (True, on the PC): Run, the moment moving, a faster pace, and the galaxy's own picture back at rest.

## Found by filming it (25 Dec 2026)
- On the RTX 4070 the galaxy went black for one frame each time its disc was grown anew. The old light cloud was let go
  before the new one was drawn, so the same shaders were built again, in the background since STG6, with nothing to show
  meanwhile. `gpu-light-cloud.ts` now lets a cloud go one frame late: 3 programs built at a new disc before, 0 after.
- Its automatic exposure jumped too, by up to a third, as a companion passing close came into the meter a step at a time.
  While time plays the reading is eased over a second of picture time (`Galaxy3D.svelte` `eased`); at rest it is as read.
- Run and the shuttle go by the picture time (`pictureFrame`), so `ssePictureTime` films them frame by frame.
- `scripts/trailer/collision.mjs` films the h2 collision (trailer, timescale sequence).

## The disc is laid in a worker (29 Dec 2026)
- On the RTX 4070 time ran at 48 frames a second with a stop of 0.3 to 0.5 s about every two seconds: the disc of the next
  date being laid on the page's own thread. While time plays it is now laid in a worker (`galaxy-light-runner.ts`,
  `galaxy-light-worker.ts`), and the disc before stays up until it is ready. One is laid at a time and each is shown as it
  comes. When play stops, the moment is held until the disc of that date is up.
- Everything else is laid at once, as before: the first picture, another galaxy or band, a date picked at rest, and a film
  (held picture time waits for each).
- The dust's one shared tile does not cross: the page puts its own back, or the graphics card would keep a texture a disc.
- The chart is held raw in `GalaxyChart.svelte`: a proxy cannot be sent to a worker.
- `data-disc` on the picture says `behind` while the next is laid.
- Its True check (`galaxy3d.e2e.mjs`) was red now and then on the PC. The picture was right: a quick machine stopped play
  before a new disc was due, so the only one laid was the one it stopped at (30 Dec 2026). It now plays on until one is
  due, and counts the moments seen while one disc is laid, not over all of them.

## Next
Shells and torn dwarfs on far galaxies (GE7).
