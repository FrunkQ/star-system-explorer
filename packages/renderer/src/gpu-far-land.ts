// The land round the site as heights the shaders can march over (NG1): three nested squares, each FAR_LAND_N samples a
// side, whatever the world. One table for every ground that must know whether a distant ridge or canyon wall stands
// between it and the sun: the baked ground past its own square, the middle ground and the far ground, so a shadow
// crosses from one to the next without a step.
import { ClampToEdgeWrapping, DataArrayTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat } from "three";
import { Fn, If, Loop, abs, float, int, max, select, texture, uniform, uniformArray, vec2 } from "three/tsl";
import { curveDrop } from "./surface-patch.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export const FAR_LAND_N = 128;
const LAYERS = 3;
/** Each step of the march is this many times the one before. */
const STRIDE = 1.7;
/** The march starts this many of the table's samples away: nearer, its chords would shade their own slopes. */
const CLEAR = 2;
/** Heights are kept as a whole number of these, m, and what is left over: two half floats hold both exactly enough. */
const HIGH_M = 16;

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
        // Samples run edge to edge, held a hair inside so the outermost are still ground.
        const x = ((2 * i) / (n - 1) - 1) * h * 0.9999;
        const y = ((2 * j) / (n - 1) - 1) * h * 0.9999;
        const v = at(x, y);
        z[(l * n + j) * n + i] = (Number.isFinite(v) ? v : -HIGH_M * 1000) - curveDrop(Math.hypot(x, y), radius_m);
      }
  }
  return { halves, z };
}

export interface FarLand {
  set(t: FarLandTable | null): void;
  /**
   * The steepest rise (tan) of the land toward the sun's flat heading `dir` seen from the point `xy`, `z` (site
   * metres), counting only land at least `from` metres off; −10 where there is none. For a vertex stage.
   */
  rise(xy: N, z: N, dir: N, from: N, steps: N): N;
  dispose(): void;
}

export function createFarLand(): FarLand {
  const n = FAR_LAND_N;
  const half = new Uint16Array(LAYERS * n * n * 4);
  const tex = new DataArrayTexture(half, n, n, LAYERS);
  tex.format = RGBAFormat;
  tex.type = HalfFloatType;
  tex.minFilter = tex.magFilter = LinearFilter;
  tex.wrapS = tex.wrapT = ClampToEdgeWrapping;
  tex.needsUpdate = true;
  const uHalf = uniformArray([0, 0, 0], "float");
  const uOn = uniform(0);
  /** The layer that reaches a point `m` metres out along its longer axis. */
  const layerAt = (m: N): N => select(m.lessThan((uHalf as N).element(int(2)).mul(0.97)), int(2), select(m.lessThan((uHalf as N).element(int(1)).mul(0.97)), int(1), int(0)));
  return {
    set(t) {
      uOn.value = t ? 1 : 0;
      if (!t) return;
      (uHalf.array as number[]) = [...t.halves];
      for (let q = 0; q < t.z.length; q++) {
        const hi = Math.round(t.z[q]! / HIGH_M);
        half[q * 4] = DataUtils.toHalfFloat(hi);
        half[q * 4 + 1] = DataUtils.toHalfFloat(t.z[q]! - hi * HIGH_M);
      }
      tex.needsUpdate = true;
    },
    rise: (xy, z, dir, from, steps) =>
      Fn(() => {
        const best = float(-10).toVar();
        If(uOn.greaterThan(0.5), () => {
          const cell = (uHalf as N).element(layerAt(max(abs(xy.x), abs(xy.y)))).mul(2 / (n - 1));
          const dist = max(cell.mul(CLEAR), from).toVar();
          Loop(steps, () => {
            const q: N = xy.add(dir.mul(dist));
            const m = max(abs(q.x), abs(q.y));
            const l = layerAt(m);
            const uv = q.div((uHalf as N).element(l)).mul(0.5).add(0.5).mul((n - 1) / n).add(0.5 / n);
            const t: N = (texture(tex, vec2(uv.x, uv.y)) as N).depth(l).level(float(0));
            const there = select(m.lessThan((uHalf as N).element(int(0))), t.x.mul(HIGH_M).add(t.y).sub(z).div(dist), float(-10));
            best.assign(max(best, there));
            dist.mulAssign(STRIDE);
          });
        });
        return best;
      })(),
    dispose() {
      tex.dispose();
    },
  };
}
