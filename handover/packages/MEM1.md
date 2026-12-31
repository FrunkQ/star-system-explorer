# MEM1: the Solar System in True stops taking memory as it reads worlds

31 Dec 2026, thread "Fix unclickable planets and Earth's looks". Asked by the coordinator after a two-minute run on the RTX 4070:
the page's own buffers went from 150 to 1,115 MB and the picture kernel's memory from 240 to 1,184 MB, about 60 MB each a world.

## What held it

The page (named by a heap snapshot after 7 minutes, 1,410 MB of buffers):
- Each world's look kept a whole copy of its kernel tiles. The ground picture is made in a worker, and the tiles it was made from
  came back with it: about 40 bytes a sample beside the 8 the picture is laid from. The session and the card held theirs as well.
- Finer tiles (3 MB each) stayed whole after they were laid. The system's worlds were warmed to level 1 until they passed 400 MB,
  given up all at once, and read again, for as long as the page was open.
- A world's face and the ground under its clouds are the same pictures; finer tiles were laid on each separately and held twice.
- None of it was counted in the page's picture budget, and nothing had ever set that budget for a device.

The picture kernel (the page's own 410 requests replayed on a native build that counts):
- It held 382 MB by the store's count and over 800 MB in truth. An atlas keeps the grounds, craters and stamps of the tiles it has
  made. They fill after the atlas is weighed, so no budget ever saw them: some 15 MB a world.
- Tiles, which the page keeps itself, pushed out the atlases they are made from: 25 of 44 dropped, six worked out twice.

## The mend

- `texture-ladder.ts`: a composite keeps its tiles as laid (`LaidTile`, 8 bytes a sample), never the kernel's.
- `finer-tiles.ts`: a finer tile is swapped for its laid self once the picture has it. A world is warmed only while a quarter of the
  budget stays free, so nothing is warmed only to be given up.
- Past the page's whole budget only worlds warmed ahead give up finer tiles. Worlds on screen would be read again at once.
- `true-store.ts`: finer tiles are laid once on faces that are shared.
- `picture-memory.ts`: one budget, now set by device (448 MB with 8 GB or more, else 256 MB). The kernel's ground is counted once
  however many stores hold it (`groundHeldBy`), and the oldest world's goes first. What is drawn (`true`) is counted, never dropped.
- `sse-kept`: only the last three results read keep working of their own between calls (`Weigh::drop_working`). Answers the asker keeps
  (`Stage::HANDED_OVER`, the tiles) may fill half the store, and go before atlases past that. A desktop kernel's budget is 256 MB.

No answer changes: no golden moved.

## Measured (cloud, Solar System in True, clock stopped)

| | Before | After |
|---|---|---|
| Page's buffers, 3.5 minutes in | about 1,600 MB, falling and climbing without end | 515 to 527 MB for the last 30 s |
| Picture kernel (second worker) | 1,416 MB at 4 minutes, climbing | 750 MB, the same for the last minute |
| First worker | 286 MB | 286 MB |
| Same 410 requests, native: fullest moment | 1,293 MB | 734 MB |
| Same requests: atlases worked out | 44 for 38 worlds | 38 |
| Same requests: time | 135.9 s | 135.6 s |

One run each. The native figures are from before the atlas's weight also counted its grid, rivers and lakes, so the kernel gives up
a little sooner than they show.
