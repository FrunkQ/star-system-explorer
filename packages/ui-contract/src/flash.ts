// Lightning over a place, as events (WX2; audioscope and ground weather design, section 24). The kernel gives the rate
// of flashes there now; this file says when each one comes, where, how large it is and how it forks, by keyed draws, so
// the picture's flash and the sound's thunder are the same flash and every screen gets the same one. Alex, 19 Dec 2026:
// a flash has "a 'size'. Ie. It forks and each forks keeps it going".
import { hash32 } from "./sound.ts";

export interface Flash {
  /** Names it: the same key makes the same flash everywhere. */
  key: string;
  /** When it begins, on the clock the rate was read for, seconds. */
  at_s: number;
  /** Where its first strike lands, m east and north of the listener's site. */
  x: number;
  y: number;
  /** The whole length of its main channel, m: up to the cloud, then on through it. */
  size_m: number;
  /** When each stroke lights the channel, seconds after it begins, and how bright against the first. */
  strokes: readonly { t: number; share: number }[];
}

/** A stream of keyed numbers, 0 to 1. */
export function keyedStream(key: string): () => number {
  let a = hash32(key);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The draws are made in stretches of the clock this long, so a window asked for twice gives the same flashes. */
const BUCKET_S = 10;
/** No stretch holds more than this many: a sky that busy reads as one glow. */
const BUCKET_MOST = 40;

function count(mean: number, r: () => number): number {
  if (mean > 30) return Math.min(BUCKET_MOST, Math.round(mean));
  let k = 0;
  let p = Math.exp(-mean);
  let sum = p;
  const u = r();
  while (u > sum && k < BUCKET_MOST) (k++, (p *= mean / k), (sum += p));
  return k;
}

export interface FlashAsk {
  /** Names the place and its weather. */
  key: string;
  /** Flashes on a square metre each second. */
  rate_m2_s: number;
  /** How far round the site to look, m. */
  reach_m: number;
  /** How high the charged cloud's underside and the level its long channels run at are, m above the site. */
  cloud_m: number;
  /** The widest a flash can grow: the width of the charged cloud, m. */
  widest_m: number;
}

/**
 * The flashes that begin from `from_s` to `to_s`, in order. Uneven, never a beat: a keyed Poisson draw a stretch.
 * Sizes are mostly one strike with a long tail (fudge register, WX2-flash).
 */
export function flashesBetween(o: FlashAsk, from_s: number, to_s: number): Flash[] {
  const mean = o.rate_m2_s * Math.PI * o.reach_m ** 2 * BUCKET_S;
  if (!(mean > 0) || !(to_s > from_s)) return [];
  const out: Flash[] = [];
  for (let b = Math.floor(from_s / BUCKET_S); b * BUCKET_S < to_s; b++) {
    const r = keyedStream(`${o.key}/${b}`);
    const n = count(mean, r);
    for (let i = 0; i < n; i++) {
      const at_s = (b + r()) * BUCKET_S;
      const d = o.reach_m * Math.sqrt(r());
      const way = 2 * Math.PI * r();
      const least = Math.max(200, o.cloud_m);
      const size_m = Math.min(Math.max(least, o.widest_m), least * Math.pow(1 - r(), -0.8));
      const strokes = [{ t: 0, share: 1 }];
      while (strokes.length < 8 && r() < 0.62) strokes.push({ t: strokes[strokes.length - 1]!.t + 0.03 + 0.07 * r(), share: 0.35 + 0.5 * r() });
      if (at_s >= from_s && at_s < to_s) out.push({ key: `${o.key}/${b}/${i}`, at_s, x: d * Math.cos(way), y: d * Math.sin(way), size_m, strokes });
    }
  }
  return out.sort((a, b) => a.at_s - b.at_s);
}

/** One stretch of a flash's channel: its two ends (m, z up from the ground), how strong, and when the light gets there. */
export interface Stretch {
  a: [number, number, number];
  b: [number, number, number];
  weight: number;
  /** Seconds after the flash begins. */
  t: number;
  /** True for a strike to the ground, false for a channel running through the cloud. */
  strike: boolean;
}

/**
 * How fast a channel creeps through a cloud, m/s: the negative leader's 10⁵. Positive leaders go at 2 × 10⁴, and the
 * fastest negative ones, beside positive strikes to the ground, at up to 8 × 10⁵
 * (van der Velde and Montanyà 2013, doi:10.1002/2013JD020257).
 */
const CREEP_M_S = 1e5;
/** How deep forks fork. */
const DEEPEST = 5;

/**
 * The flash's shape: a wandering strike from the ground to the cloud, then, for a flash larger than that, a channel on
 * through the cloud that forks, each fork forking again, and drops further strikes. `step_m` is the length of a
 * stretch: fine for the picture and for sound, whose pulses must overlap. `most` caps the stretches.
 */
export function flashShape(f: Flash, cloud_m: number, step_m: number, most = 20000): { stretches: Stretch[]; strikes: number; forks: number } {
  const r = keyedStream(`${f.key}/shape`);
  const stretches: Stretch[] = [];
  const top = Math.max(200, cloud_m);
  let strikes = 1;
  let forks = 0;
  // Turns are the same per metre whatever the step, so the coarse picture and the fine sound wander alike.
  const bend = 0.5 * Math.sqrt(step_m);
  const pull = 1 - Math.pow(0.96, step_m);
  const walk = (from: readonly [number, number, number], to: readonly [number, number, number], len: number, weight: number, strike: boolean, depth: number, t0: number) => {
    let [x, y, z] = from;
    let [dx, dy, dz] = to;
    for (let run = 0; run < len && stretches.length < most; run += step_m) {
      dx += (r() - 0.5) * bend + (to[0] - dx) * pull;
      dy += (r() - 0.5) * bend + (to[1] - dy) * pull;
      dz += (r() - 0.5) * bend * 0.6 + (to[2] - dz) * pull;
      const n = Math.hypot(dx, dy, dz) || 1;
      const [ux, uy, uz] = [dx / n, dy / n, dz / n];
      const a: [number, number, number] = [x, y, z];
      x += ux * step_m;
      y += uy * step_m;
      z += uz * step_m;
      if (!strike) z += (top - z) * Math.min(1, 0.002 * step_m);
      const landed = strike && to[2] < 0 && z <= 0;
      if (landed) z = 0;
      const t = strike ? t0 : t0 + run / CREEP_M_S;
      stretches.push({ a, b: [x, y, z], weight: weight * (0.4 + 1.2 * r()), t, strike });
      if (landed) return;
      if (strike && depth === 0 && r() < 0.0012 * step_m) walk([x, y, z], [(r() - 0.5) * 2, (r() - 0.5) * 2, -0.35], 300 + 900 * r(), weight * 0.35, true, DEEPEST, t);
      if (strike) continue;
      const left = len - run;
      if (depth < DEEPEST && left > 800 && r() < step_m / (6000 * 2 ** depth)) {
        const turn = (r() < 0.5 ? -1 : 1) * (0.35 + 0.9 * r());
        const [c, s] = [Math.cos(turn), Math.sin(turn)];
        forks++;
        walk([x, y, z], [to[0] * c - to[1] * s, to[0] * s + to[1] * c, 0], Math.min(left * 0.6, 1000 * Math.exp(2.7 * r())), weight * 0.7, false, depth + 1, t);
      }
      if (r() < step_m / 14000) (strikes++, walk([x, y, z], [0, 0, -1], 3 * top, weight, true, DEEPEST, t));
    }
  };
  walk([f.x, f.y, 0], [0, 0, 1], top, 1, true, 0, 0);
  if (f.size_m > top * 1.05) {
    const way = 2 * Math.PI * r();
    const end = stretches[stretches.length - 1]!.b;
    walk(end, [Math.cos(way), Math.sin(way), 0], f.size_m - top, 0.8, false, 1, 0);
  }
  return { stretches, strikes, forks };
}

/** How long one stroke's glow takes to fall to a third, seconds. */
const GLOW_S = 0.06;
/** The most changes of brightness a screen shows in any second (24.4; the sound is never capped). */
export const FLASHES_A_SECOND = 3;

/**
 * How bright a flash shows `t` seconds after it begins, 0 to 1. `calm` (reduced motion) is one slow glow. Its strokes
 * past the cap join the glow already there instead of making a new jump, so a screen never flickers faster than it may.
 */
export function flashGlow(f: Flash, t: number, calm = false): number {
  if (t < 0) return 0;
  if (calm) return 0.35 * Math.min(1, t / 0.5) * Math.exp(-Math.max(0, t - 0.5) / 0.5);
  const last = f.strokes[f.strokes.length - 1]!.t;
  // One rise at the first stroke, held through the rest, then the fall: one change, however many strokes.
  return t <= last ? 0.75 + 0.25 * Math.exp(-t / GLOW_S) : 0.75 * Math.exp(-(t - last) / (GLOW_S * 2));
}

/** The flashes a screen may show: one that would begin within a third of a second of the one before is left as its glow. */
export function withinCap(flashes: readonly Flash[], per_second = FLASHES_A_SECOND): Flash[] {
  const out: Flash[] = [];
  for (const f of flashes) if (!out.length || f.at_s - out[out.length - 1]!.at_s >= 1 / per_second) out.push(f);
  return out;
}
