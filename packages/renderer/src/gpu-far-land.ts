// The land's shadow round the site (NG1): three nested squares, each FAR_LAND_N samples a side, whatever the world. For
// the sun where it stands, each sample keeps the height the land toward the sun shades there and how far off that land
// is, worked out on the processor in one sweep away from the sun. A shader then asks one question of one picture, so
// every ground, the stones and what is built on it agree on what a distant ridge or canyon wall hides.
//
// A march in the shader stepped over most rims: each level of the ground stepped at its own distances, and one found a
// far crater's rim that its neighbours missed, a black band round the eye (Moon, 43 S 11 W, sun low, 27 Dec 2026).
import { ClampToEdgeWrapping, DataArrayTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat, Vector2 } from "three";
import { Fn, If, abs, atan, float, int, max, select, smoothstep, texture, uniform, uniformArray, varying, vec2 } from "three/tsl";
import { curveDrop } from "./surface-patch.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** Fine enough for the ground read round the site (up to 321 samples over the finest square): with 128 a rim's crest fell
 * between samples by turns, and its shadow's edge had even teeth (Moon, 20 S 20 E, 27 Dec 2026). */
export const FAR_LAND_N = 256;
const LAYERS = 3;
/** Land nearer than this many of the table's samples is not asked about: its chords would shade their own slopes. */
const CLEAR = 2;
/** Heights are kept as a whole number of these, m, and what is left over: two half floats hold both exactly enough. */
const HIGH_M = 16;
/** The most a half float holds. At night land shades the sky to any height, and three.js writes a line on the console for
 * each number over this: about 100,000 a sweep held the page 10 s at every new piece of ground (Mars, 20 S 60 E). */
const HALF_MOST = 65504;
const toHalf = (v: number) => DataUtils.toHalfFloat(Math.max(-HALF_MOST, Math.min(HALF_MOST, v)));
/** The sun has moved, for the sweep, by this much of its direction: a tenth of the Sun's width from the Earth. */
const SUN_STEP = 9e-4;
/** Samples run edge to edge, held a hair inside so the outermost are still ground. */
const INSIDE = 0.9999;
/** Time a frame gives to a sweep for a sun that moved, ms (a whole one takes about 20). */
const SWEEP_MS = 2;

/** The half widths of the nested squares, widest first, and each one's heights (m over the site's level plane). */
export interface FarLandTable {
  halves: readonly number[];
  z: Float32Array;
}

/** The table read from `at` (a height at site metres; NaN beyond the ground known, which casts nothing). */
export function farLandTable(at: (x: number, y: number) => number, halves: readonly number[], radius_m: number): FarLandTable {
  const n = FAR_LAND_N;
  const z = new Float32Array(LAYERS * n * n);
  for (let l = 0; l < LAYERS; l++) {
    const h = halves[l]!;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const x = ((2 * i) / (n - 1) - 1) * h * INSIDE;
        const y = ((2 * j) / (n - 1) - 1) * h * INSIDE;
        const v = at(x, y);
        z[(l * n + j) * n + i] = (Number.isFinite(v) ? v : -HIGH_M * 1000) - curveDrop(Math.hypot(x, y), radius_m);
      }
  }
  return { halves, z };
}

/** For each sample: the height, m over the site's level plane, up to which the land toward the sun shades it (its own
 * ground's where nothing does), and how far off, m, the land that does so stands. */
export interface LandShadow {
  top: Float32Array;
  off: Float32Array;
}

/** The sweep: `dir` is the sun's flat heading (unit), `tan` its height over the level plane. Widest square first, so a finer one takes what comes in over its edge from the wider. A row at a time, so a frame can stop part way. */
export function* landShadowRows(t: FarLandTable, dir: readonly [number, number], tan: number): Generator<void, LandShadow, void> {
  const n = FAR_LAND_N;
  const top = new Float32Array(t.z.length);
  const off = new Float32Array(t.z.length);
  const alongX = Math.abs(dir[0]) >= Math.abs(dir[1]);
  const [major, minor] = alongX ? dir : [dir[1], dir[0]];
  const sign = major >= 0 ? 1 : -1;
  const lean = minor / Math.abs(major);
  const at = (l: number, a: number, b: number) => (l * n + (alongX ? b : a)) * n + (alongX ? a : b);
  for (let l = 0; l < LAYERS; l++) {
    const cell = (2 * t.halves[l]! * INSIDE) / (n - 1);
    const len = cell / Math.abs(major);
    // The same place in the wider square, in its samples.
    const ratio = l > 0 ? t.halves[l]! / t.halves[l - 1]! : 0;
    const wider = (v: number) => (v - (n - 1) / 2) * ratio + (n - 1) / 2;
    for (let q = 0; q < n; q++) {
      const a = sign > 0 ? n - 1 - q : q;
      for (let b = 0; b < n; b++) {
        const k = at(l, a, b);
        top[k] = t.z[k]!;
        const a1 = a + sign;
        const b1 = b + lean;
        let h = -Infinity;
        let d = 0;
        if (a1 >= 0 && a1 < n && b1 >= 0 && b1 <= n - 1) {
          const b0 = Math.min(n - 2, Math.floor(b1));
          const f = b1 - b0;
          h = top[at(l, a1, b0)]! * (1 - f) + top[at(l, a1, b0 + 1)]! * f;
          d = off[at(l, a1, b0)]! * (1 - f) + off[at(l, a1, b0 + 1)]! * f;
        } else if (l > 0) {
          const [u, v] = [wider(a1), wider(b1)];
          const [u0, v0] = [Math.floor(u), Math.floor(v)];
          const [fu, fv] = [u - u0, v - v0];
          h = d = 0;
          for (const [du, dv, w] of [[0, 0, (1 - fu) * (1 - fv)], [1, 0, fu * (1 - fv)], [0, 1, (1 - fu) * fv], [1, 1, fu * fv]] as const) {
            h += w * top[at(l - 1, u0 + du, v0 + dv)]!;
            d += w * off[at(l - 1, u0 + du, v0 + dv)]!;
          }
        }
        if (h - len * tan > top[k]!) {
          top[k] = h - len * tan;
          off[k] = d + len;
        }
      }
      yield;
    }
  }
  return { top, off };
}

/** The whole sweep at once. */
export function landShadow(t: FarLandTable, dir: readonly [number, number], tan: number): LandShadow {
  const rows = landShadowRows(t, dir, tan);
  for (;;) {
    const r = rows.next();
    if (r.done) return r.value;
  }
}

export interface FarLand {
  set(t: FarLandTable | null): void;
  /** The sun's direction in the site's frame (unit), each frame. New land is swept at once; for a sun that has moved the
   * last sweep stays while the next is worked out over some frames. */
  sun(x: number, y: number, z: number): void;
  /** Whether a sweep is on its way. */
  busy(): boolean;
  /** The steepest rise (tan) of the land toward the sun seen from the point `xy`, `z` (site metres); −10 where there is
   * none. For a vertex stage. */
  rise(xy: N, z: N): N;
  /** The share of the sun's disc, of angular radius `sun_r`, the land leaves clear there: the horizon at a mesh's corners, the share at its pixels. */
  clear(xy: N, z: N, sun_r: N): N;
  dispose(): void;
}

export function createFarLand(): FarLand {
  const n = FAR_LAND_N;
  const half = new Uint16Array(LAYERS * n * n * 4);
  const next = new Uint16Array(half.length);
  const tex = new DataArrayTexture(half, n, n, LAYERS);
  tex.format = RGBAFormat;
  tex.type = HalfFloatType;
  tex.minFilter = tex.magFilter = LinearFilter;
  tex.wrapS = tex.wrapT = ClampToEdgeWrapping;
  tex.needsUpdate = true;
  const uHalf = uniformArray([0, 0, 0], "float");
  const uOn = uniform(0);
  const uDir = uniform(new Vector2(1, 0));
  const uTan = uniform(0);
  const uUp = uniform(0);
  let table: FarLandTable | null = null;
  let swept: readonly [number, number, number] | null = null;
  let job: { rows: Generator<void, void, void>; sun: readonly [number, number, number] } | null = null;
  /** The sweep for a sun, then the picture's numbers from it, and last the picture and its sun together. */
  function* sweep(of: FarLandTable, [x, y, z]: readonly [number, number, number]): Generator<void, void, void> {
    const flat = Math.hypot(x, y);
    const dir: [number, number] = flat > 1e-4 ? [x / flat, y / flat] : [1, 0];
    const tan = z / Math.max(flat, 1e-4);
    const s = yield* landShadowRows(of, dir, tan);
    for (let q = 0; q < s.top.length; q++) {
      const hi = Math.round(s.top[q]! / HIGH_M);
      next[q * 4] = toHalf(hi);
      next[q * 4 + 1] = toHalf(s.top[q]! - hi * HIGH_M);
      next[q * 4 + 2] = toHalf(s.off[q]! / HIGH_M);
      if (q % n === n - 1) yield;
    }
    half.set(next);
    tex.needsUpdate = true;
    uDir.value.set(...dir);
    uTan.value = tan;
    uUp.value = Math.asin(Math.min(1, Math.max(-1, z)));
  }
  /** The layer that reaches a point `m` metres out along its longer axis. */
  const layerAt = (m: N): N => select(m.lessThan((uHalf as N).element(int(2)).mul(0.97)), int(2), select(m.lessThan((uHalf as N).element(int(1)).mul(0.97)), int(1), int(0)));
  const rise = (xy: N, z: N): N =>
    Fn(() => {
      const best = float(-10).toVar();
      If(uOn.greaterThan(0.5), () => {
        const clear = (uHalf as N).element(layerAt(max(abs(xy.x), abs(xy.y)))).mul((2 * CLEAR) / (n - 1));
        const q: N = xy.add(uDir.mul(clear));
        const m = max(abs(q.x), abs(q.y));
        const l = layerAt(m);
        const uv = q.div((uHalf as N).element(l)).mul(0.5).add(0.5).mul((n - 1) / n).add(0.5 / n);
        const t: N = (texture(tex, vec2(uv.x, uv.y)) as N).depth(l).level(float(0));
        // Shaded up to `top` there, by land `off` away: how far this point lies under or over the sun's ray past it.
        const over = t.x.mul(HIGH_M).add(t.y).sub(uTan.mul(clear)).sub(z);
        best.assign(select(m.lessThan((uHalf as N).element(int(0))), uTan.add(over.div(t.z.mul(HIGH_M).add(clear))), float(-10)));
      });
      return best;
    })();
  return {
    set(t) {
      uOn.value = t ? 1 : 0;
      table = t;
      swept = null;
      job = null;
      if (t) (uHalf.array as number[]) = [...t.halves];
    },
    sun(x, y, z) {
      if (!table) return;
      // One on its way is finished first, wherever the sun has gone since: begun again at every step, none would be.
      if (!job && (!swept || Math.hypot(x - swept[0], y - swept[1], z - swept[2]) >= SUN_STEP)) job = { rows: sweep(table, [x, y, z]), sun: [x, y, z] };
      if (!job) return;
      const until = swept ? performance.now() + SWEEP_MS : Infinity;
      do {
        if (!job.rows.next().done) continue;
        swept = job.sun;
        job = null;
      } while (job && performance.now() < until);
    },
    busy: () => job !== null,
    rise,
    clear(xy, z, sun_r) {
      const horizon: N = varying(atan(rise(xy, z)));
      return smoothstep(horizon.sub(sun_r), horizon.add(sun_r), uUp);
    },
    dispose() {
      tex.dispose();
    },
  };
}
