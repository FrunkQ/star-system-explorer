// How finely a globe is cut for its size on screen (gpu.ts): presentation only.

/**
 * Segments round a sphere drawn `disc_px` across for its limb to look round: each facet's bulge, r (1 - cos(π / n)),
 * under half a pixel. 220 px wants 33; a disc filling a 4K screen about 140.
 */
export function limbSegments(disc_px: number): number {
  const r = disc_px / 2;
  if (!(r > 1)) return 16;
  return Math.ceil(Math.PI / Math.acos(Math.max(-1, 1 - 0.5 / r)));
}
