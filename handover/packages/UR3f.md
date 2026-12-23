# UR3f: a bulge that stands out edge on

After UR3e the PC still saw no bulge standing out of an edge-on disc. Two causes, one of them no fault:

- **The disc hid it.** The old light was one disc with the thin and thick heights mixed by the history's thick-disc mark, so a
  galaxy whose history had heated it became a slab half a kiloparsec high all over. A heated galaxy keeps its thin disc and
  has a faint thick one through it. They are now laid apart (0.3 and 0.9 kpc). The thick one's share is the kernel's own
  `thick_disc_msun` over the disc's stars (43% in the merged test galaxy, 9% in the quiet one), else the mark's strength.
  Light is moved in height, and the thick disc's share no longer follows the arms.
- **The galaxy filmed has next to no bulge**: 2.6% of its stars (its history had few mergers). It is a bulgeless spiral like
  NGC 5907, and should show none. The kernel grows bulges from mergers alone; bars and disc instabilities also build them
  in real galaxies, so quiet ones may come out too bare. That is a kernel change (core golden), not done here.

First try, filmed at f0642093c: thick parts strewn one by one among the thin. In a quiet galaxy that left a few alone, seen
as lumps and an abrupt shoulder. Now each ring has its own even thick layer, 24 wide emitters.

In the merged test galaxy, 3 kpc out, the light a kiloparsec up is now 9% of the plane's (it was 19%).

## The film at f0642093c (RTX 4070, 1920 by 1080), before the thick layer was made even

Median 18 ms on every flight and run, 95th centile 18.1, at most 5 frames over 25 ms. The leaps in brightness and the return
to full size are gone. Left open: exposure rises 1.32 times in about a fiftieth of a second at 4.17 s of the sideways pass (a
dark cloud goes by; an exposure that takes time to follow, as a camera's does, would hide it); one 6% exposure step in flight
2 at 13.22 s (1.4% of brightness); a little combing at 4 kpc.

## Checks

`galaxy-light.test.ts`: the thin disc kept, the thick one through it, and that one even (red with one mean height, and red
with the strewn parts). Pictures: `sse4/handover-screens/UR3e-screens/bulge-after.png`, drawn in software.
