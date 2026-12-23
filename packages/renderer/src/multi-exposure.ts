// Three exposures in one picture (Alex, 23 Dec 2026: "a composite photo with centre at lower exposure so we can see a
// galaxy with dwarf galaxies and streams", "a dynamic exposure lens that shows the range", "3 exposures - each designed to
// show host galaxy, dwarf galaxies and stellar streams"). A galaxy's companions and
// the streams of what it tore apart are up to thousands of times fainter than its disc, so one exposure shows one or
// the other. The galaxy keeps the camera's ordinary exposure; its companion galaxies and its streams are each drawn as
// a light cloud of their own at a longer one, over the disc too, where no real telescope could part them: the camera
// bar and the notes say it is a composite (ui-contract camera-bar.ts `multiNote`).
//
// This file holds the sum only: how long each longer exposure is. It is one number for all the dwarfs and one for all
// the streams, so among themselves a bright dwarf still looks brighter than a faint one.

/** The faint things' emitters (one of galaxy-light.ts `apart`): widths in the cloud's units and whole outputs. */
export interface FaintLight {
  sigma: Float32Array;
  lum: Float64Array;
}

/** The longest an exposure runs over the ordinary one: 13 stops, about a second against two hours. */
export const LONGEST = 2 ** 13;
/** The brightness (1 is white) a middling one's middle is put at, before the print's own stretch: a dwarf galaxy as a
 * bright spot, a stream softer, as it lies over the galaxy and must not hide it. */
const PUT_AT = { dwarfs: 1, streams: 0.35 } as const;

/**
 * The middle brightness of the faint things (cd/m², `unit_m` metres to the cloud's unit): each one's own middle,
 * averaged in stops and counted by the square root of its light, between the one giant that would hide the rest and
 * the many specks that would burn the giants out. It reads all of them, in frame or not, from no particular place, so
 * the exposure never jumps as the camera moves. 0 when there are none.
 */
export function faintLight(w: FaintLight, unit_m: number): number {
  let sum = 0;
  let logs = 0;
  for (let i = 0; i < w.sigma.length; i++) {
    const lum = w.lum[i]!;
    const s = w.sigma[i]!;
    if (!(lum > 0) || !(s > 0)) continue;
    const share = Math.sqrt(lum);
    sum += share;
    logs += share * Math.log(lum / (8 * Math.PI * Math.PI * s * s));
  }
  return sum > 0 ? Math.exp(logs / sum) / (unit_m * unit_m) : 0;
}

/** Under this brightness even at the longest exposure, a thing is not in the picture (a stream spread over megaparsecs). */
const SHOWS = 0.02;

/** How many times longer than the ordinary exposure (`scale`: picture brightness per cd/m²) theirs runs; 0 when not even
 * the longest would show them, so nothing claims to. */
export function longerFor(kind: keyof typeof PUT_AT, faint_cd: number, scale: number): number {
  if (!(faint_cd > 0 && scale > 0)) return 0;
  const shown = faint_cd * scale;
  return shown * LONGEST < SHOWS ? 0 : Math.max(1, Math.min(LONGEST, PUT_AT[kind] / shown));
}
