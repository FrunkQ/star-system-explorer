# LA2: a star ages smoothly in Look ahead (25 Dec 2026)

Asked by: Alex, 25 Dec 13:15 UTC (the intro video's timescale sequence). The shot is Look ahead in True, filmed step by
step. The first film showed four faults; two more were left open by LA1. All six are here.

**1. The surface changed completely from one age to the next.** Every age was read at its own moment of the star's clock,
so the kernel drew new spots, cells and loops each time; and the cells' homes were a lattice made for each count, so one
cell fewer moved them all. Now every age is read at one moment (`LOOK_AHEAD_MOMENT_S`; the kernel is still told the true
age), and the homes are one endless list (Roberts' R2 sequence) of which a star takes as many as it has cells. This also
moves the cells of the live star once: same count, size, life and contrast, other places. Granules fade in as they grow
large enough to show, where they used to appear at once.

**2. The surface drew smooth, then gained its cells.** `readStarAges` reads the star at every age in the background as
soon as a look ahead opens, from the age in view on (243 ages in about 7 s in Node, 8 a read). Until an age's own surface is
there it wears its neighbour's (`carriedStar`), at its own size and colour.

**3. The outer layers vanished.** The kernel already works out a planetary nebula (`read_nebulae`). `Session.lookAhead`
now asks it for the shell at every snapshot after the death, and True draws it as light in space (`star-nebula.ts`, on
the one Light mechanism, with the shared cloudy detail). It starts at the giant's surface, passes the planets in months, and fades
in some thousands of years. The ageing model's steps after the death went from the giant straight to hundreds of
millions of years, so base-time gained `outflow_steps` and `outflow_s`: 45 steps from 0.05 to 30,000 years after the death.

**4. Belts did not widen.** `beltsMoved`: by the planets' own rule. Views keep today's scale through a look
ahead (`SystemScene.drawn_au`), so the widening is seen and is not lost to a refit.

**5. Worlds set loose vanished.** The kernel's `unbound` event now carries `speed_away_kms`; `sceneAt` moves the world out along
its way until three times the outermost orbit of today, and no orbit is drawn for it.

**6. No Run.** Look ahead has Run and Pause at 3, 8 or 20 ages a second, on the picture's clock.

The panel says how long after the death an age is ("29.12 Gyr, 91 d after it threw off its outer layers"), where forty ages in
a row would have read the same.

**Goldens.** `time.json` and `time-generated.json` moved on purpose: more snapshots, so more chronicle events, another
digest and work count. Every event in them is the same at the same date. The core golden (`contract.jsonl`) did not move.

**Fudge rows.** `la2-shed-shell.md`, `la2-shell-fade-and-gas.md`, `la2-star-surface-moment.md` (light and rendering), `la2-leaving-worlds-and-belts.md`, `la2-belts-moved.md` (orbits and formation).

**Left as it was.** The temperate zone keeps today's place. A supernova itself is still not drawn at system level. Other
stars of the system keep today's face. The shell is drawn in system True only, not on the chart or the star's card.
