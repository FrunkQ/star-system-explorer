# Y5t: no stars behind Earth, and a drawing refused at a long shutter (1 Jan 2027)

Two faults seen on the PC opening Earth from orbit in True straight from the start page, at an eight minute shutter.
Neither was the auroras': plain main had both.

**No stars.** The brightest step (to magnitude 4) was meant to come at once, but it was read in the backdrop's lane, behind
every picture of every world. In headless Chromium on one kernel the first star came at 92 s and all 9,336 at 152 s.
- `session.ts`: a sky read with `behind: "first"` goes ahead of the world pictures, once the page's own asks have been
  answered for a moment, and is still counted apart from them. `sky-store.ts` `first`, for the brightest step only.
- `SystemPicture.svelte` asks for that step so. Earth's first face still comes at 23 s, and the first 643 stars at 55 s.
- Tried and left: `soon`, in turn with the page's own asks. Stars at 35 s, but the page's asks took 26 s and not 4, and Earth's
  face 54 s and not 23. The first sky read builds the stars around here, 31 s of kernel (2 to 8 s a part, half a second once built).
- Left: that first 31 s is the kernel's, and it is what the wait now is.

**A drawing refused.** WebGPU would not draw a pass that read the picture it wrote. The running mean keeps two pictures and
swaps them; a long shutter changes their kind and tries the passes out again (`finish.ts` `tryOut`), and the mean's pass
was still set to read the one it read last, after the swap the one it writes. It is set afresh there now.

**Checks.** `picture-queue.test.ts` (the order), `sky-behind.test.ts` (one step first, no part read twice) and
`finish-passes.test.ts` (no pass reads what it writes, after a mean of any length, with a stand-in renderer). The first and last seen to
fail without their fix. Owed: a look on the PC's graphics card in WebGPU.
