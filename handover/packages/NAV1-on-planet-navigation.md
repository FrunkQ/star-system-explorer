# NAV1: points of interest, the map on the ground, the jump, and how fast a hop is

Thread "Build on-planet navigation by map", 7 Dec 2026. Alex's words are in `status/on-planet-navigation.md`.

## What was there already
- Land's Choose step already had a world map (the six level-0 tiles) with the survey register's landmarks, and a
  press planned a descent. Once down, the only way elsewhere was Take off and choose again.
- The kernel already labels every generated feature (GU3d `named::Labeller`: id `<kind>@<key>`, address
  `feature:<id>`, notable by prominence) and a ground read with a site at or above the stamped size is a region scan
  returning labelled stamps, rivers and register features. The photoreal ladder's point-of-interest shots
  (`scripts/trailer/ladder.mjs`) picked from those scans with code of its own.

## What NAV1 adds
- `ui-contract/src/points-of-interest.ts`: one list from those reads (register, region scan, rivers, caves), notable
  first; the region scan size (`POI_SCAN`, 60 km at 400 m); a per-world book for the page's life that remembers what
  has been scanned so a place is not scanned twice. Shared with the ladder script (its own copy deleted).
- Names: the kernel's name is shown as given (IAU, a typed rename, a GM's name, or the naming rules on a made-up
  world). On a world with measured heights (`surface.heights`, L7) a feature the kernel made up below the data is
  shown by what it is ("Crater, 1.2 km"), so a real place never gets an invented name.
- `views/surface/src/SurfaceMap.svelte`: a Map button on the ground opens a sheet over the view (the ground keeps
  drawing). Around here: the far ground Land already read, ±60 km, shaded relief in the kernel's own reflectance,
  with the region scan's points. The world: the same picture Land chooses on (`paintWorld`, now shared), the
  register's places and every point found, the areas scanned. You are a marker pointing your way. A press on a point,
  a list row or anywhere goes there. The scan runs in the background with a working bar (no share is claimed: the
  kernel does not report a scan's progress); nothing waits on it.
- The jump: the way down's ground arrival, `ctx.goPlace(groundPlace(system, world, lat, lon, { height_m: 0,
  heading_deg }))`: no descent, the eye put on the ground facing the way it faced. Only a seat that `mayScout` may
  press (the game master by default; the "scout" role once the one permission check lands); one that may not is told
  why.

## How fast a hop is (cloud CPU, real kernel in a worker; `node scripts/hop-speed.ts`)
Raw rows: project files `sse4/handover-screens/NAV1-screens/nav1-hop-speed-cloud.json`. A hop reads what Land reads
round a new place. "Standing" is when the ground can be drawn from the kernel's tiles; "detail" adds the ground
character and the landforms round the site (the baked ground sharpens after).

| World | Globe, once | Register, once | New place: standing / detail | Same place or 3 km over: standing / detail | 40 km over (inside the scan) | Region scan 60 km |
|---|---|---|---|---|---|---|
| Europa | 2.8 s | 3.2 s | 1.7-2.0 / 2.1-2.4 s | 0.06 / 0.4 s | 0.9 s | 0.17-0.26 s |
| Moon | 3.3 s | 0.4 s | 2.0-2.9 / 2.5-3.5 s | 0.04-0.06 / 0.4 s | 1.4 s | 0.16-0.21 s |
| Mercury | 1.3 s | 0.5 s | 2.0-2.3 / 2.3-2.7 s | 0.09-0.14 / 0.4 s | 1.2 s | 0.27-0.36 s |
| Io | 1.1 s | 2.9 s | 1.4-2.1 / 1.7-2.7 s | 0.05 / 0.4 s | 0.9 s | 0.11-0.14 s |
| Mars | 2.4 s | 3.9 s | 2.2-2.5 / 2.7-3.1 s | 0.12 / 0.7 s | 2.0 s | 0.20-0.25 s |
| Venus | 1.7 s | 0.9 s | 1.4-2.0 / 1.9-2.6 s | 0.08-0.09 / 0.6 s | 0.9 s | 0.19-0.31 s |
| Earth | 1.6 s | 1.1 s | 1.7-2.3 / 1.9-2.6 s | 0.10-0.15 / 0.4 s | 1.0 s | 0.23-0.24 s |

After the one ground atlas merged (PR 1039, quick tiles 256 samples; raw rows
`nav1-hop-speed-cloud-after-atlas.json`), standing times are unchanged but the detail step is slower:

| World | Globe, once | Register, once | New place: standing / detail | Same place or 3 km over: standing / detail | 40 km over | Region scan |
|---|---|---|---|---|---|---|
| Europa | 6.9 s | 1.3 s | 1.8-2.3 / 3.5-4.5 s | 0.06 / 1.1-1.3 s | 1.0 / 3.4 s | 0.12-0.16 s |
| Moon | 1.6 s | 1.7 s | 2.0-3.4 / 3.5-5.1 s | 0.04 / 1.0-1.2 s | 1.5 / 3.6 s | 0.11-0.14 s |
| Mercury | 3.0 s | 1.9 s | 2.5-3.1 / 4.3-4.5 s | 0.13 / 1.1-1.2 s | 1.2 / 2.8 s | 0.27-0.41 s |
| Io | 3.5 s | 0.9 s | 1.3-2.3 / 3.1-4.3 s | 0.06 / 1.1-1.4 s | 0.9 / 2.3 s | 0.07-0.14 s |
| Mars | 5.7 s | 2.0 s | 2.6-2.7 / 4.5-5.5 s | 0.09 / 1.3-1.4 s | 1.8 / 4.6 s | 0.17-0.23 s |
| Venus | 2.4 s | 1.2 s | 2.0-2.6 / 3.7-4.1 s | 0.09 / 1.1 s | 0.9 / 2.2 s | 0.19-0.21 s |
| Earth | 2.1 s | 1.1 s | 1.8-3.1 / 2.7-4.0 s | 0.12 / 0.8-1.3 s | 1.2 / 2.1 s | 0.16-0.26 s |

The ground character now reads the full 256-sample tiles (about 1 to 2.5 s after standing, from 0.3 to 0.8 s): the
ground atlas thread's own log names it as a GA2 candidate (ground character per sample). Standing does not wait on
it.

- It keeps up. A hop to a new place is about 2 to 3 seconds on a cloud CPU; back to a place already seen, or next
  door, is a tenth of a second, because Land and the way down share the near rung of tiles. Earth is no slower than
  the Moon: a hop reads a fixed handful of tiles whatever the world.
- Where it waits: the first ground tiles at a new place (two to four 256-sample tiles at the near level, about 0.25
  s each, and four at the far level); the world's register once per world (up to 4 s on Mars, kept by the kernel
  after); the ground character (0.3 to 0.8 s, after standing). The region scan is cheap (under 0.4 s).
- The cave survey (20 to 110 ms) and the region scan run again on every return: the kept-results thread is making
  both kept stages.
- In the browser (headless Chromium on 4 cloud cores, software WebGL, Earth sample): the map's region scan finished
  within 50 ms of opening. A press to a new place stood there in 8.5 to 9 s and drew the finer ground (True) by 12.5
  to 14 s; a second hop 12 s. The kernel's own log shows why: the 13 tiles read through the picture worker took
  0.4 to 1.2 s each there (0.25 s in Node alone), because the software-drawn view takes the same cores, and the press
  took about 1 s before its first ask. A real GPU frees those cores; the time on Alex's PC is still to be measured.
  Levers found, not taken here (Land's reads are the way down's and the landing's): stand on the near and far ground
  first and read the baked ground's own tiles after; skip the descent plan when arriving to scout.
- Earth's region scans at Hawaii and the Grand Canyon latitudes found no labelled stamps at 400 m and up: the
  generated Earth stamps few landforms; its register's places and rivers still show.

## Checks
- `packages/ui-contract/test/points-of-interest.test.ts` (unit): reads to points, no made-up names on measured
  worlds, typed and GM names kept, one book a world, the ladder's pick.
- `tests/ui/surface-map.e2e.mjs` (browser): land, open the map, points and the eye on it, both scales, press a point;
  prints the times (a record, not a gate). Shots: project files `sse4/handover-screens/NAV1-screens/`.
