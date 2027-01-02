// The ground's look finer than its mesh, on the GPU (NG1): ground-relief.ts's one picture, read at the width that puts
// one of its texels on about one pixel, wherever the ground is. Shared by the baked ground, its rocks, the standing rock
// and the middle and far ground, so no edge between them shows as a change of grain.
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType } from "three";
import { atan, clamp, cos, cross, dFdx, dFdy, dot, exp2, float, floor, fract, length, log2, max, min, mix, positionWorld, pow, select, sin, smoothstep, sqrt, texture, vec2, vec3 } from "three/tsl";
import { GRIT_HURST, GRIT_M, relief, RELIEF_NODE, RELIEF_SIZE, SLOPE_RANGE, STEEPEST } from "./ground-relief.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** How a pixel lies on the ground: its two edges in camera-relative metres, and the metres one picture texel should span. */
export interface PixelOnGround {
  dx: N;
  dy: N;
  foot: N;
}
export interface ReliefRead {
  /** Slope along the plane's two axes (rise over run). */
  slope: N;
  /** Its height as a rank, even over 0 to 1. */
  rank: N;
  /** How open the point is to the sky, 1 on average. */
  open: N;
}
export interface Relief {
  /** The pixel at the surface being drawn (its long side counts only past what the picture's filter takes in). */
  pixel(): PixelOnGround;
  /**
   * The ground finer than its mesh at `q` (metres on a plane fixed to the place, axes `ax`, `ay`), its slope from
   * `log2_slope` (at a metre) and `hurst`, and from its grit's `grit` (tan of its roughness angle; ground-relief.ts
   * `gritSlope`). `close`: the same place measured from the nearest multiple of CLOSE_WRAP_M, for pictures too fine to be
   * placed by metres from the site.
   */
  at(q: N, ax: N, ay: N, px: PixelOnGround, log2_slope: N, hurst: N, grit?: N, close?: N): ReliefRead;
  dispose(): void;
}

/** Patches of mantle are up to about this wide, m: a pixel wider than that holds many, and shows mostly their mix (fudge row ng1-mantle-patches). */
const PATCH_M: readonly [number, number] = [0.25, 16];
/** How much of the difference between mantle and bare rock is seen, near and from far: the air leaves a film of dust on bare rock, and a drift is thin at its edge. */
const NEAR_PATCH = 0.35;
const FAR_PATCH = 0.2;
/**
 * The share of a point a mantle over `share` of the ground covers: the lowest-ranked ground first, its edge `edge` wide
 * in rank; and, where a pixel spans `foot` metres and so many patches, nearer the plain share. Its mean is the share.
 */
export const groundCover = (share: N, rank: N, edge: N, foot: N): N => {
  // Never wider than what is left on either side of it: past that the edge would run off the ranks and the mean with it.
  const wide = max(min(edge, min(share, float(1).sub(share))), float(1e-3));
  const drawn = float(1).sub(smoothstep(share.sub(wide), share.add(wide), rank)).mul(select(share.greaterThan(0.002), float(1), float(0)));
  const seen = mix(float(NEAR_PATCH), float(FAR_PATCH), smoothstep(float(Math.log2(PATCH_M[0])), float(Math.log2(PATCH_M[1])), log2(foot)));
  return mix(share, drawn, seen);
};
/** What rock and mantle add to the colour the ground has as a whole, `cover` of the point mantled (ground-relief.ts `coverContrast`). */
export const coverTint = (contrast: N, share: N, cover: N): N => contrast.mul(mix(float(1), float(1).sub(share).div(max(share, float(0.02))).negate(), cover));

/** Headings a wall's picture is laid along: the nearest is off by a sixteenth of a turn at most, a squeeze of 8%. */
const WALL_HEADINGS = 8;
/**
 * The level direction a steep face's picture runs along, from its normal's level part `nh`: the nearest of a few fixed
 * ones, the change from one to the next made ragged by `jitter` (even about 0). A direction that turned with the normal
 * itself moved the picture by metres for a hair's turn, since places are measured from the site: a face that was not
 * quite flat drew contour lines (RTX 4070, 27 Dec 2026).
 */
export const wallAlong = (nh: N, jitter: N): N => {
  const step = (2 * Math.PI) / WALL_HEADINGS;
  const a = floor(atan(nh.x, nh.y.negate()).div(step).add(jitter.mul(0.2)).add(0.5)).mul(step);
  return vec2(cos(a), sin(a));
};

/** A face is worn smooth up to this many pixels wide, or its grain reads as a knit rather than stone. */
export const FACE_PIXELS = 2;
/** A rock face's own roughness finer than its shape: its root mean square slope a metre wide as log2, and its Hurst exponent (fudge row ng1-rock-faces). */
export const FACE_SLOPE = Math.log2(0.1);
export const FACE_HURST = 0.9;
/** How many times wider the second, coarser read of the ranks is: patches keep their place while the eye comes closer. */
const COARSE = 8;
/** A place is kept to this many metres for the finest pictures (a whole number of their repeats): a tenth of a micron, where metres from a site a kilometre off are good to 60. */
export const CLOSE_WRAP_M = 8;
/** Pictures repeating within this many metres are placed by it: none is that fine from a standing person's eyes. */
const CLOSE_REPEAT_M = 1 / 16;
/** The least a pixel spans, m: the ground seen from a few millimetres up (a 5 mm picture). */
const FINEST_PIXEL_M = 3e-6;
/** The mean of the picture's openness (ground-relief.ts). */
const OPEN_MEAN = 0.85;

/** `anisotropy`: how much longer than wide a pixel's patch of ground may be before the picture is read coarser. `hex` hides the picture's repeat (three reads for one). */
export function createRelief(anisotropy: number, hex: boolean): Relief {
  const tex = new DataTexture(relief(), RELIEF_SIZE, RELIEF_SIZE, RGBAFormat, UnsignedByteType);
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.needsUpdate = true;
  const plain = (uv: N, dx: N, dy: N): N => texture(tex, uv).grad(dx, dy);
  /** Three reads at the corners of a hexagonal grid, each shifted by a keyed offset, blended by closeness (Mikkelsen 2022, as the kit's). */
  const tiled = (uv: N, dx: N, dy: N): N => {
    if (!hex) return plain(uv, dx, dy);
    const g = uv.mul(2);
    const sk = vec2(g.x.sub(g.y.mul(0.57735027)), g.y.mul(1.15470054));
    const base = floor(sk);
    const f = fract(sk);
    const fz = float(1).sub(f.x).sub(f.y);
    const up: N = fz.greaterThan(0);
    const w = select(up, vec3(fz, f.y, f.x), vec3(fz.negate(), float(1).sub(f.y), float(1).sub(f.x)));
    const shift = (v: N): N => {
      const q = fract(vec3(v.x, v.y, v.x).mul(vec3(0.1031, 0.103, 0.0973)));
      const r = q.add(dot(q, vec3(q.y, q.z, q.x).add(33.33)));
      return fract(vec2(r.x.add(r.y).mul(r.z), r.x.add(r.z).mul(r.y)));
    };
    const read = (v: N): N => plain(uv.add(shift(v)), dx, dy);
    const a = pow(w.x, float(5));
    const b = pow(w.y, float(5));
    const c = pow(w.z, float(5));
    return read(select(up, base, base.add(vec2(1, 1)))).mul(a)
      .add(read(select(up, base.add(vec2(0, 1)), base.add(vec2(1, 0)))).mul(b))
      .add(read(select(up, base.add(vec2(1, 0)), base.add(vec2(0, 1)))).mul(c))
      .div(max(a.add(b).add(c), float(1e-6)));
  };
  return {
    pixel() {
      const dx: N = dFdx(positionWorld);
      const dy: N = dFdy(positionWorld);
      // The pixel's patch of ground is an ellipse: its long and short half-axes from the two edges.
      const E = dot(dx, dx);
      const G = dot(dy, dy);
      const F = dot(dx, dy);
      const long = sqrt(max(E.add(G).add(sqrt(E.sub(G).mul(E.sub(G)).add(F.mul(F).mul(4)))).mul(0.5), float(1e-16)));
      const short = length(cross(dx, dy)).div(long);
      return { dx, dy, foot: max(max(short, long.div(anisotropy)), float(FINEST_PIXEL_M)) };
    },
    at(q, ax, ay, px, log2_slope, hurst, grit, close) {
      const lw = log2(px.foot.mul(RELIEF_SIZE));
      const k = floor(lw);
      const t = lw.sub(k);
      const gx = vec2(dot(px.dx, ax), dot(px.dx, ay));
      const gy = vec2(dot(px.dy, ax), dot(px.dy, ay));
      // Each doubling is its own ground: shifted, so the two never line up.
      const off = (n: N): N => vec2(fract(n.mul(0.618034)), fract(n.mul(0.754878)));
      const read = (n: N, times: number, one: (uv: N, dx: N, dy: N) => N): N => {
        const s = exp2(n).mul(times);
        const from = close ? select(s.lessThanEqual(float(CLOSE_REPEAT_M)), close, q) : q;
        return one(from.div(s).add(off(n.add(times))), gx.div(s), gy.div(s));
      };
      const a = read(k, 1, tiled);
      const b = read(k.add(1), 1, tiled);
      // Two unlike pictures mixed are flatter than either: their spread is given back.
      const even = float(1).div(sqrt(t.mul(t).add(float(1).sub(t).mul(float(1).sub(t)))));
      const m: N = mix(a, b, t);
      const spread = (v: N): N => clamp(v.sub(0.5).mul(even).add(0.5), float(0), float(1));
      const coarse = spread(mix(read(k, COARSE, plain).x, read(k.add(1), COARSE, plain).x, t));
      // The mean of two even spreads, spread evenly again (the area under a triangle).
      const u = spread(m.x).add(coarse).mul(0.5);
      const rank = select(u.lessThan(0.5), u.mul(u).mul(2), float(1).sub(float(1).sub(u).mul(float(1).sub(u)).mul(2)));
      const node = lw.add(Math.log2(RELIEF_NODE));
      const broad = exp2(log2_slope.add(hurst.sub(1).mul(node)));
      const fine = grit ? grit.mul(min(exp2(node.sub(Math.log2(GRIT_M)).mul(GRIT_HURST - 1)), float(1))) : float(0);
      const steep = min(sqrt(broad.mul(broad).add(fine.mul(fine))), float(STEEPEST));
      return { slope: m.yz.sub(0.5).mul(2 * SLOPE_RANGE).mul(even).mul(steep), rank, open: m.w.div(OPEN_MEAN) };
    },
    dispose() {
      tex.dispose();
    },
  };
}
