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

import { DISC, discLights, DWARF_LIGHTS, dwarfLights, FLAT } from "./strewn.ts";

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

/** How many times over that the brightest one may go: past it a dwarf is a white ball with none of its own shape. */
const BURNT = 1.6;

/** The brightness (1 is white) the inner half of a companion shown with the galaxy may have before the galaxy gives way. */
const BESIDE = 0.5;

/**
 * The middle brightness of the faint things (cd/m², `unit_m` metres to the cloud's unit): each one's own middle,
 * averaged in stops and counted by the square root of its light, between the one giant that would hide the rest and
 * the many specks that would burn the giants out. It reads all of them, in frame or not, from no particular place, so
 * the exposure never jumps as the camera moves. 0 when there are none.
 */
export function faintLight(w: FaintLight, unit_m: number): number {
  let sum = 0;
  let logs = 0;
  let most = 0;
  for (let i = 0; i < w.sigma.length; i++) {
    const lum = w.lum[i]!;
    const s = w.sigma[i]!;
    if (!(lum > 0) || !(s > 0)) continue;
    const share = Math.sqrt(lum);
    sum += share;
    const middle = lum / (8 * Math.PI * Math.PI * s * s);
    logs += share * Math.log(middle);
    most = Math.max(most, middle);
  }
  return sum > 0 ? Math.max(Math.exp(logs / sum), most / BURNT) / (unit_m * unit_m) : 0;
}

/** The dwarfs of a cloud, each one's lights (strewn.ts `dwarfLights`) added up again: its half-light radius and its light. */
export function wholeDwarfs(sigma: Float32Array, lum: Float64Array): FaintLight {
  const n = Math.floor(sigma.length / DWARF_LIGHTS);
  const first = dwarfLights(0)[0]!.size * Math.cbrt(FLAT);
  return { sigma: Float32Array.from({ length: n }, (_, k) => sigma[k * DWARF_LIGHTS]! / first), lum: Float64Array.from({ length: n }, (_, k) => lum.subarray(k * DWARF_LIGHTS, (k + 1) * DWARF_LIGHTS).reduce((a, v) => a + v, 0)) };
}

/** The side of the squares `columnLight` adds up in, in the cloud's units (kpc). */
const SQUARE = 1;

/**
 * The middle brightness (cd/m²) of light strewn as thousands of small grains, whose own brightness says nothing of the
 * whole's: added up in squares as seen along each of the three axes, then averaged in stops, counted by
 * their light, so the thick of a stream is not burnt out. The same from everywhere, so the exposure holds still as the camera moves.
 */
export function columnLight(w: { at: Float32Array; lum: Float64Array }, unit_m: number): number {
  let sum = 0;
  let logs = 0;
  for (const [a, b] of [[0, 1], [0, 2], [1, 2]] as const) {
    const squares = new Map<string, number>();
    for (let i = 0; i < w.lum.length; i++) {
      const k = `${Math.floor(w.at[3 * i + a]! / SQUARE)},${Math.floor(w.at[3 * i + b]! / SQUARE)}`;
      squares.set(k, (squares.get(k) ?? 0) + w.lum[i]!);
    }
    for (const lum of squares.values()) {
      if (!(lum > 0)) continue;
      sum += lum;
      logs += lum * Math.log(lum / (4 * Math.PI * SQUARE * SQUARE));
    }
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

/** The mean brightness, cd/m², of a galaxy's inner half (`half` in units of `unit_m` metres). */
export const middleLight = (lum: number, half: number, unit_m: number): number => lum / (8 * Math.PI * Math.PI * (half * unit_m) ** 2);

let far0 = 0;
const discFar = () => (far0 ||= discLights(0).reduce((a, l) => a + l.share * (l.at[0] ** 2 + l.at[1] ** 2 + l.at[2] ** 2), 0));

/** The brightest of the companions drawn as discs (strewn.ts `discLights`, one after another), as `middleLight`. */
export function heavyLight(w: { at: Float32Array; lum: Float64Array }, unit_m: number): number {
  let most = 0;
  for (let from = 0; from + DISC.lights <= w.lum.length; from += DISC.lights) {
    let [all, x, y, z] = [0, 0, 0, 0];
    for (let i = from; i < from + DISC.lights; i++) {
      const l = w.lum[i]!;
      all += l;
      x += l * w.at[3 * i]!;
      y += l * w.at[3 * i + 1]!;
      z += l * w.at[3 * i + 2]!;
    }
    if (!(all > 0)) continue;
    let far = 0;
    for (let i = from; i < from + DISC.lights; i++) far += (w.lum[i]! / all) * ((w.at[3 * i]! - x / all) ** 2 + (w.at[3 * i + 1]! - y / all) ** 2 + (w.at[3 * i + 2]! - z / all) ** 2);
    // Its half-light radius is 1 in `discLights`, so its lights' mean square distance there says it here.
    most = Math.max(most, middleLight(all, Math.sqrt(far / discFar()), unit_m));
  }
  return most;
}

/**
 * How much shorter the galaxy's own exposure is for a companion as heavy as itself, shown with it: one that would burn
 * out is brought half way back (in stops) to white, so both keep their shapes. `away` is 0 inside the galaxy, where the
 * galaxy alone is the picture, and 1 far enough off to see them both.
 */
export function besideHeavy(heavy_cd: number, scale: number, away: number): number {
  const over = (heavy_cd * scale) / BESIDE;
  return over > 1 ? over ** (-0.5 * Math.min(1, Math.max(0, away))) : 1;
}
