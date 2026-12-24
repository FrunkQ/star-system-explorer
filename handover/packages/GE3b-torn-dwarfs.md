# GE3b, second part: torn dwarfs and shells, close up

Alex, 23 Dec 2026, with a picture of a disc and thin speckled streams passing over it. The kernel has laid out lasting
streams and shells since GH4b; this draws them.

## True
- Drawn as the kernel's beads stand, a stream was a smooth slab with teeth along its edge. `strewn.ts` reads each
  strand's curve, width and depth back from its beads and strews up to 16,000 lights along it: a wash, and fine grains.
  Stars stray sideways round the host at their own distance, so a turning edge is a curved shell.
- All the light is kept. Lights are shared among satellites by the square root of their light.
- A real stream is far fainter than its galaxy and shows only with the Multi-exposure camera. Its exposure is now metered
  by the column of light (`columnLight`), since one grain's brightness says nothing of the stream's.

## Chart
- The disc carries the torn stars as dots, and each shell's turning edge as an arc where its cap is seen edge on
  (`torn-marks.ts`).
- Streams reach past the disc the chart is cut to, so a figure beside it shows them whole, to scale, from above and from the
  side, with the stars on streams and on shells.
- The remains come with the galaxy's light, half a second's read. The chart draws first and reads it in the picture lane,
  and only for a galaxy that has a halo of other galaxies' stars.

## Good examples (seed, cell, halo)
Streams h1 -1.0.-1/3, g3 0.1.-1/0, h2 -1.0.-1/1, and old, faint and wound a1 0.0.0/1. Shells g3 0.1.0/0, a1 -1.-1.0/2.

## Fudge
GE3b-strewn-stars.

## Tests
`strewn.test.ts`: width and depth read back; light kept; as wide and as deep as the strand; a shell curved at its radius;
the meter the same however finely the light is strewn; the arcs from above and from the side.

## Next
Dwarfs orbiting and coming apart as time plays; then the same marks on far galaxies (GE7).
